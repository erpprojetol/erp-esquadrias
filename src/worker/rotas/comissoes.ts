import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../tipos';
import { exigirPermissao } from '../autenticacao';
import { registrarAuditoria } from '../auditoria';
import { ErroNegocio } from '../lib/crud';

/**
 * Comissões de vendedores, calculadas sobre o que foi RECEBIDO (baixas das contas a receber dos pedidos).
 * O percentual fica congelado no orçamento na aprovação; sem ele, vale o do cadastro do vendedor.
 * Cada recebimento gera comissão uma única vez (tabela comissoes_pagas).
 */

const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida');

const SQL_BASE = `
  SELECT b.id AS baixa_id, b.data, b.valor_centavos AS recebido_centavos,
         l.descricao, p.id AS pedido_id, printf('%04d/%d', p.seq, p.ano) AS pedido_numero, c.nome AS cliente_nome,
         u.id AS vendedor_id, u.nome AS vendedor_nome,
         COALESCE(o.comissao_percentual, u.comissao_percentual, 0) AS percentual,
         CAST(ROUND(b.valor_centavos * COALESCE(o.comissao_percentual, u.comissao_percentual, 0) / 100.0) AS INTEGER) AS comissao_centavos,
         cp.lancamento_id AS comissao_lancamento_id
  FROM baixas b
  JOIN lancamentos l ON l.id = b.lancamento_id AND l.tipo = 'receber'
  LEFT JOIN pedido_parcelas pp ON pp.id = l.parcela_pedido_id
  JOIN pedidos p ON p.id = COALESCE(l.pedido_id, pp.pedido_id)
  JOIN orcamentos o ON o.id = p.orcamento_id
  JOIN usuarios u ON u.id = o.vendedor_id
  JOIN clientes c ON c.id = p.cliente_id
  -- Comissão cuja conta a pagar foi cancelada volta a ficar pendente.
  LEFT JOIN comissoes_pagas cp ON cp.baixa_id = b.id AND cp.lancamento_id IN (SELECT id FROM lancamentos WHERE cancelado = 0)
  WHERE b.estornado = 0 AND b.data BETWEEN ? AND ?`;

interface Item {
  baixa_id: number;
  data: string;
  recebido_centavos: number;
  descricao: string;
  pedido_id: number;
  pedido_numero: string;
  cliente_nome: string;
  vendedor_id: number;
  vendedor_nome: string;
  percentual: number;
  comissao_centavos: number;
  comissao_lancamento_id: number | null;
}

export const rotasComissoes = new Hono<AppEnv>()
  .use(exigirPermissao('financeiro'))

  .get('/', async (c) => {
    const q = z.object({ de: data, ate: data }).parse(c.req.query());
    const { results } = await c.env.DB.prepare(`${SQL_BASE} ORDER BY u.nome, b.data`).bind(q.de, q.ate).all<Item>();
    const mapa = new Map<number, any>();
    for (const i of results) {
      const v = mapa.get(i.vendedor_id) ?? { vendedor_id: i.vendedor_id, nome: i.vendedor_nome, recebido_centavos: 0, comissao_centavos: 0, lancada_centavos: 0, a_lancar_centavos: 0, itens: [] };
      v.recebido_centavos += i.recebido_centavos;
      v.comissao_centavos += i.comissao_centavos;
      if (i.comissao_lancamento_id) v.lancada_centavos += i.comissao_centavos;
      else v.a_lancar_centavos += i.comissao_centavos;
      v.itens.push(i);
      mapa.set(i.vendedor_id, v);
    }
    const vendedores = [...mapa.values()];
    return c.json({
      vendedores,
      totais: {
        recebido_centavos: vendedores.reduce((s, v) => s + v.recebido_centavos, 0),
        comissao_centavos: vendedores.reduce((s, v) => s + v.comissao_centavos, 0),
        a_lancar_centavos: vendedores.reduce((s, v) => s + v.a_lancar_centavos, 0),
      },
    });
  })

  /** Lança no contas a pagar a comissão ainda não lançada do vendedor no período (uma conta por pedido). */
  .post('/lancar', async (c) => {
    const d = z.object({ vendedor_id: z.number().int().positive(), de: data, ate: data, vencimento: data }).strict().parse(await c.req.json());
    const db = c.env.DB;
    const { results } = await db.prepare(`${SQL_BASE} AND u.id = ? AND cp.baixa_id IS NULL ORDER BY p.id, b.data`).bind(d.de, d.ate, d.vendedor_id).all<Item>();
    const pendentes = results.filter((i) => i.comissao_centavos > 0);
    if (!pendentes.length) throw new ErroNegocio(400, 'Não há comissão a lançar neste período.');
    const categoria = await db
      .prepare("SELECT id FROM plano_contas WHERE linha_custo = 'comissoes' AND tipo = 'despesa' AND ativo = 1 ORDER BY codigo LIMIT 1")
      .first<{ id: number }>();
    if (!categoria) throw new ErroNegocio(400, 'Cadastre no plano de contas uma categoria de despesa do tipo "Comissões".');

    const porPedido = new Map<number, Item[]>();
    for (const i of pendentes) porPedido.set(i.pedido_id, [...(porPedido.get(i.pedido_id) ?? []), i]);
    const grupo = `comissao-${d.vendedor_id}-${Date.now()}`;
    const u = c.get('usuario');
    let total = 0;
    for (const [pedidoId, itens] of porPedido) {
      const valor = itens.reduce((s, i) => s + i.comissao_centavos, 0);
      total += valor;
      const pct = itens[0].percentual;
      await db.batch([
        db
          .prepare(
            `INSERT INTO lancamentos (tipo, descricao, pedido_id, categoria_id, valor_centavos, vencimento, competencia, observacoes, grupo)
             VALUES ('pagar', ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            `Comissão ${itens[0].vendedor_nome} · Pedido ${itens[0].pedido_numero}`,
            pedidoId,
            categoria.id,
            valor,
            d.vencimento,
            d.ate,
            `${pct}% sobre ${itens.length} recebimento(s) de ${d.de.split('-').reverse().join('/')} a ${d.ate.split('-').reverse().join('/')}.`,
            grupo,
          ),
        ...itens.map((i) => db.prepare('DELETE FROM comissoes_pagas WHERE baixa_id = ?').bind(i.baixa_id)),
        ...itens.map((i) =>
          db
            .prepare('INSERT INTO comissoes_pagas (baixa_id, lancamento_id, vendedor_id, valor_centavos) VALUES (?, (SELECT MAX(id) FROM lancamentos), ?, ?)')
            .bind(i.baixa_id, d.vendedor_id, i.comissao_centavos),
        ),
      ]);
    }
    await registrarAuditoria(db, u, c.req.raw, { acao: 'lancar_comissao', entidade: 'usuarios', entidadeId: d.vendedor_id, depois: { ...d, total_centavos: total, pedidos: porPedido.size } }).run();
    return c.json({ ok: true, total_centavos: total, lancamentos: porPedido.size }, 201);
  });
