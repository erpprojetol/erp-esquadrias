import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../tipos';
import { ErroAcesso, exigirPermissao } from '../autenticacao';
import { registrarAuditoria } from '../auditoria';
import { pode } from '../permissoes';

/**
 * Relatório de vendas: o que foi vendido (pedidos gerados, sem os cancelados) por mês, contra a meta,
 * com recortes por cliente, vendedor, material (alumínio, PVC…) e tipologia.
 * Datas no fuso de Brasília (os registros ficam em UTC).
 */

const DIA_PEDIDO = "date(p.criado_em, '-3 hours')";
const DIA_ORC = "date(o.criado_em, '-3 hours')";

export const rotasVendas = new Hono<AppEnv>()
  .use(exigirPermissao('pedidos'))

  .get('/', async (c) => {
    const q = z.object({ ano: z.coerce.number().int().min(2000).max(2100), mes: z.coerce.number().int().min(1).max(12).optional() }).parse(c.req.query());
    const db = c.env.DB;
    const mm = (m: number) => String(m).padStart(2, '0');
    const de = q.mes ? `${q.ano}-${mm(q.mes)}-01` : `${q.ano}-01-01`;
    const ate = q.mes ? `${q.ano}-${mm(q.mes)}-31` : `${q.ano}-12-31`;
    const base = `FROM pedidos p WHERE p.status <> 'cancelado' AND ${DIA_PEDIDO} BETWEEN ? AND ?`;

    const [serie, metas, resumo, recebido, orcs, clientes, vendedores, materiais, tipologias] = await Promise.all([
      db
        .prepare(`SELECT CAST(strftime('%m', ${DIA_PEDIDO}) AS INTEGER) AS mes, SUM(p.valor_total_centavos) AS vendido, COUNT(*) AS pedidos ${base} GROUP BY 1`)
        .bind(`${q.ano}-01-01`, `${q.ano}-12-31`)
        .all<{ mes: number; vendido: number; pedidos: number }>(),
      db.prepare('SELECT mes, valor_centavos FROM metas_vendas WHERE ano = ?').bind(q.ano).all<{ mes: number; valor_centavos: number }>(),
      db.prepare(`SELECT COALESCE(SUM(p.valor_total_centavos), 0) AS vendido, COUNT(*) AS pedidos, COALESCE(SUM(p.custo_orcado_centavos), 0) AS custo ${base}`).bind(de, ate).first<{ vendido: number; pedidos: number; custo: number }>(),
      db
        .prepare(
          `SELECT COALESCE(SUM(b.valor_centavos + b.juros_centavos - b.desconto_centavos), 0) AS v FROM baixas b JOIN lancamentos l ON l.id = b.lancamento_id
           WHERE l.tipo = 'receber' AND b.estornado = 0 AND b.data BETWEEN ? AND ?`,
        )
        .bind(de, ate)
        .first<{ v: number }>(),
      db
        .prepare(
          `SELECT COUNT(DISTINCT o.ano || '-' || o.seq) AS emitidos,
                  COUNT(DISTINCT CASE WHEN o.status = 'aprovado' THEN o.ano || '-' || o.seq END) AS aprovados,
                  COUNT(DISTINCT CASE WHEN o.status = 'recusado' THEN o.ano || '-' || o.seq END) AS recusados
           FROM orcamentos o WHERE o.revisao = 0 AND ${DIA_ORC} BETWEEN ? AND ?`,
        )
        .bind(de, ate)
        .first<{ emitidos: number; aprovados: number; recusados: number }>(),
      db
        .prepare(`SELECT c.nome, SUM(p.valor_total_centavos) AS valor, COUNT(*) AS pedidos ${base.replace('FROM pedidos p', 'FROM pedidos p JOIN clientes c ON c.id = p.cliente_id')} GROUP BY c.id ORDER BY valor DESC LIMIT 10`)
        .bind(de, ate)
        .all(),
      db
        .prepare(
          `SELECT COALESCE(u.nome, 'Sem vendedor') AS nome, SUM(p.valor_total_centavos) AS valor, COUNT(*) AS pedidos
           ${base.replace('FROM pedidos p', 'FROM pedidos p JOIN orcamentos o ON o.id = p.orcamento_id LEFT JOIN usuarios u ON u.id = o.vendedor_id')}
           GROUP BY u.id ORDER BY valor DESC`,
        )
        .bind(de, ate)
        .all(),
      db
        .prepare(
          `SELECT COALESCE(li.material_base, 'avulso') AS material, SUM(i.preco_unit_centavos * i.quantidade) AS valor, SUM(i.quantidade) AS pecas
           ${base.replace('FROM pedidos p', 'FROM pedidos p JOIN orcamento_itens i ON i.orcamento_id = p.orcamento_id LEFT JOIN tipologias t ON t.id = i.tipologia_id LEFT JOIN linhas li ON li.id = t.linha_id')}
           GROUP BY 1 ORDER BY valor DESC`,
        )
        .bind(de, ate)
        .all(),
      db
        .prepare(
          `SELECT COALESCE(t.nome, 'Itens avulsos') AS nome, SUM(i.quantidade) AS pecas,
                  ROUND(SUM(COALESCE(i.largura_mm, 0) * COALESCE(i.altura_mm, 0) * i.quantidade) / 1000000.0, 2) AS m2,
                  SUM(i.preco_unit_centavos * i.quantidade) AS valor
           ${base.replace('FROM pedidos p', 'FROM pedidos p JOIN orcamento_itens i ON i.orcamento_id = p.orcamento_id LEFT JOIN tipologias t ON t.id = i.tipologia_id')}
           GROUP BY t.id ORDER BY valor DESC LIMIT 10`,
        )
        .bind(de, ate)
        .all(),
    ]);

    const metaMes = new Map(metas.results.map((m) => [m.mes, m.valor_centavos]));
    const vendMes = new Map(serie.results.map((s) => [s.mes, s]));
    const meta = q.mes ? metaMes.get(q.mes) ?? 0 : [...metaMes.values()].reduce((s, v) => s + v, 0);
    return c.json({
      periodo: { de, ate },
      vendido_centavos: resumo!.vendido,
      pedidos: resumo!.pedidos,
      ticket_medio_centavos: resumo!.pedidos ? Math.round(resumo!.vendido / resumo!.pedidos) : 0,
      margem_orcada_percentual: resumo!.vendido ? Math.round(((resumo!.vendido - resumo!.custo) / resumo!.vendido) * 1000) / 10 : null,
      meta_centavos: meta,
      recebido_centavos: recebido!.v,
      orcamentos: { ...orcs!, conversao_percentual: orcs!.emitidos ? Math.round((orcs!.aprovados / orcs!.emitidos) * 1000) / 10 : null },
      meses: Array.from({ length: 12 }, (_, k) => ({
        mes: k + 1,
        vendido_centavos: vendMes.get(k + 1)?.vendido ?? 0,
        pedidos: vendMes.get(k + 1)?.pedidos ?? 0,
        meta_centavos: metaMes.get(k + 1) ?? 0,
      })),
      por_cliente: clientes.results,
      por_vendedor: vendedores.results,
      por_material: materiais.results,
      por_tipologia: tipologias.results,
      pode_editar_metas: pode(c.get('usuario').perfil, 'configuracoes', true),
    });
  })

  .put('/metas', async (c) => {
    const u = c.get('usuario');
    if (!pode(u.perfil, 'configuracoes', true)) throw new ErroAcesso(403, 'Só o administrador define as metas.');
    const d = z
      .object({
        ano: z.number().int().min(2000).max(2100),
        metas: z.array(z.object({ mes: z.number().int().min(1).max(12), valor_centavos: z.number().int().min(0).max(100_000_000_000) })).max(12),
      })
      .strict()
      .parse(await c.req.json());
    const db = c.env.DB;
    await db.batch([
      ...d.metas.map((m) =>
        db
          .prepare('INSERT INTO metas_vendas (ano, mes, valor_centavos) VALUES (?, ?, ?) ON CONFLICT (ano, mes) DO UPDATE SET valor_centavos = excluded.valor_centavos')
          .bind(d.ano, m.mes, m.valor_centavos),
      ),
      registrarAuditoria(db, u, c.req.raw, { acao: 'definir_metas', entidade: 'metas_vendas', entidadeId: d.ano, depois: d }),
    ]);
    return c.json({ ok: true });
  });
