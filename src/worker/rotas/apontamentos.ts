import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../tipos';
import { exigirPermissao } from '../autenticacao';
import { registrarAuditoria } from '../auditoria';
import { ErroNegocio } from '../lib/crud';
import { hojeBR } from '../lib/datas';

/**
 * Apontamentos de custo da produção (consumo de materiais e serviços por pedido).
 * Ex.: "Tinta eletrostática · 1 un · R$ 100", "Perfil SU-001 · 12 m · R$ 365".
 */

export const LINHA_POR_CATEGORIA: Record<string, string> = {
  perfil: 'perfis',
  vidro: 'vidros',
  ferragem: 'ferragens',
  acessorio: 'ferragens',
  componente: 'ferragens',
  insumo: 'insumos',
  servico: 'mao_obra',
};

interface Material {
  id: number;
  codigo: string;
  descricao: string;
  categoria: string;
  unidade_compra: string;
  custo_centavos: number;
  peso_kg_m: number | null;
  comprimento_barra_mm: number | null;
}

/** Preço por unidade de consumo a partir do custo de compra (ex.: metro de perfil comprado por kg). */
export function precoPorUnidade(m: Material, unidade: string): number | null {
  if (unidade === m.unidade_compra) return m.custo_centavos;
  if (unidade === 'm') {
    if (m.unidade_compra === 'kg' && m.peso_kg_m) return m.custo_centavos * m.peso_kg_m;
    if (m.unidade_compra === 'barra' && m.comprimento_barra_mm) return (m.custo_centavos * 1000) / m.comprimento_barra_mm;
  }
  if (unidade === 'barra' && m.comprimento_barra_mm) {
    if (m.unidade_compra === 'kg' && m.peso_kg_m) return (m.custo_centavos * m.peso_kg_m * m.comprimento_barra_mm) / 1000;
    if (m.unidade_compra === 'm') return (m.custo_centavos * m.comprimento_barra_mm) / 1000;
  }
  if (unidade === 'kg' && m.peso_kg_m) {
    if (m.unidade_compra === 'm') return m.custo_centavos / m.peso_kg_m;
    if (m.unidade_compra === 'barra' && m.comprimento_barra_mm) return m.custo_centavos / ((m.peso_kg_m * m.comprimento_barra_mm) / 1000);
  }
  return null;
}

const UNIDADES = ['m', 'kg', 'barra', 'm2', 'un', 'par', 'cx', 'kit', 'l', 'h', 'serv'] as const;

const esquema = z
  .object({
    data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
    material_id: z.number().int().positive().nullish().transform((v) => v ?? null),
    descricao: z.string().trim().max(200).nullish().transform((v) => v || null),
    quantidade: z.number().positive('Informe a quantidade').max(1_000_000),
    unidade: z.enum(UNIDADES),
    valor_unit_centavos: z.number().int().min(0).max(1_000_000_000).nullish(),
    valor_total_centavos: z.number().int().min(0).max(10_000_000_000).nullish(),
    linha_custo: z.enum(['perfis', 'vidros', 'ferragens', 'insumos', 'mao_obra', 'obra', 'comissoes', 'outros']).nullish(),
    observacao: z.string().trim().max(500).nullish().transform((v) => v || null),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (!d.material_id && !d.descricao) ctx.addIssue({ code: 'custom', path: ['descricao'], message: 'Escolha um material ou descreva o item' });
    if (d.valor_unit_centavos == null && d.valor_total_centavos == null && !d.material_id)
      ctx.addIssue({ code: 'custom', path: ['valor_total_centavos'], message: 'Informe o valor' });
  });

const SQL_LISTA = `
  SELECT pc.*, m.codigo AS material_codigo, printf('%04d/%d', p.seq, p.ano) AS pedido_numero, c.nome AS cliente_nome, p.obra_nome
  FROM producao_custos pc
  JOIN pedidos p ON p.id = pc.pedido_id
  JOIN clientes c ON c.id = p.cliente_id
  LEFT JOIN materiais m ON m.id = pc.material_id`;

export const rotasApontamentos = new Hono<AppEnv>()
  .use(exigirPermissao('custos'))

  /** Lista geral (todas as produções) ou de um pedido. */
  .get('/', async (c) => {
    const q = z
      .object({
        pedido_id: z.coerce.number().int().positive().optional(),
        de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
      .parse(c.req.query());
    const where = ['pc.removido = 0'];
    const binds: unknown[] = [];
    if (q.pedido_id) { where.push('pc.pedido_id = ?'); binds.push(q.pedido_id); }
    if (q.de) { where.push('pc.data >= ?'); binds.push(q.de); }
    if (q.ate) { where.push('pc.data <= ?'); binds.push(q.ate); }
    const { results } = await c.env.DB.prepare(`${SQL_LISTA} WHERE ${where.join(' AND ')} ORDER BY pc.data DESC, pc.id DESC LIMIT 1000`)
      .bind(...binds)
      .all<any>();
    return c.json({ apontamentos: results, total_centavos: results.reduce((s, r) => s + r.valor_total_centavos, 0) });
  })

  .post('/', async (c) => {
    const body = (await c.req.json()) as Record<string, unknown>;
    const pedidoId = z.number().int().positive().parse(body?.pedido_id);
    const { pedido_id: _p, ...resto } = body;
    const d = esquema.parse(resto);
    const db = c.env.DB;
    const pedido = await db.prepare('SELECT id, status FROM pedidos WHERE id = ?').bind(pedidoId).first<{ status: string }>();
    if (!pedido) throw new ErroNegocio(404, 'Pedido não encontrado.');
    if (pedido.status === 'cancelado') throw new ErroNegocio(400, 'Pedido cancelado não recebe custos.');

    let descricao = d.descricao;
    let linha: string = d.linha_custo ?? 'insumos';
    let unit = d.valor_unit_centavos ?? null;
    if (d.material_id) {
      const m = await db.prepare('SELECT * FROM materiais WHERE id = ?').bind(d.material_id).first<Material>();
      if (!m) throw new ErroNegocio(400, 'Material não encontrado.');
      descricao = descricao ?? `${m.codigo} · ${m.descricao}`;
      linha = d.linha_custo ?? LINHA_POR_CATEGORIA[m.categoria] ?? 'outros';
      if (unit == null && d.valor_total_centavos == null) {
        const p = precoPorUnidade(m, d.unidade);
        if (p == null) throw new ErroNegocio(400, `Não há como converter o custo de "${m.unidade_compra}" para "${d.unidade}". Informe o valor.`);
        unit = Math.round(p);
      }
    }
    const total = d.valor_total_centavos ?? Math.round((unit ?? 0) * d.quantidade);
    if (unit == null) unit = Math.round(total / d.quantidade);

    const u = c.get('usuario');
    const novo = await db
      .prepare(
        `INSERT INTO producao_custos (pedido_id, data, material_id, descricao, quantidade, unidade, valor_unit_centavos, valor_total_centavos,
           linha_custo, etapa, observacao, usuario_id, usuario_nome)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
      )
      .bind(pedidoId, d.data ?? hojeBR(), d.material_id, descricao, d.quantidade, d.unidade, unit, total, linha, pedido.status, d.observacao, u.id, u.nome)
      .first();
    await registrarAuditoria(db, u, c.req.raw, { acao: 'apontar_custo', entidade: 'pedidos', entidadeId: pedidoId, depois: novo }).run();
    return c.json(novo, 201);
  })

  .delete('/:id{[0-9]+}', async (c) => {
    const id = Number(c.req.param('id'));
    const db = c.env.DB;
    const a = await db.prepare('SELECT * FROM producao_custos WHERE id = ? AND removido = 0').bind(id).first<any>();
    if (!a) throw new ErroNegocio(404, 'Apontamento não encontrado.');
    await db.batch([
      db.prepare('UPDATE producao_custos SET removido = 1 WHERE id = ?').bind(id),
      registrarAuditoria(db, c.get('usuario'), c.req.raw, { acao: 'remover_custo', entidade: 'pedidos', entidadeId: a.pedido_id, antes: a }),
    ]);
    return c.json({ ok: true });
  });
