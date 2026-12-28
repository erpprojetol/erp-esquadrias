import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../tipos';
import { exigirPermissao } from '../autenticacao';
import { registrarAuditoria } from '../auditoria';
import { ErroNegocio } from '../lib/crud';
import { carregarOrcamento } from './orcamentos';
import { cancelarReceberDoPedido, liberarParcelas } from '../lib/financeiro';
import { preverEntrega, type Prazo } from '../lib/condicoes';
import { hojeBR } from '../lib/datas';
import { opsExcluirPedido, resumoExclusao, verificarPermissaoExclusao } from '../lib/exclusao';

export const ETAPAS_PEDIDO = ['medicao', 'producao', 'pronto', 'instalacao', 'concluido'] as const;

const numeroPedido = (p: { seq: number; ano: number }) => `${String(p.seq).padStart(4, '0')}/${p.ano}`;
const AGORA = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
const dataISO = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida')
  .nullish()
  .or(z.literal(''))
  .transform((v) => (v ? v : null));

const SQL_PED = `
  SELECT p.*, c.nome AS cliente_nome, c.telefone AS cliente_telefone, c.whatsapp AS cliente_whatsapp,
         o.seq AS orcamento_seq, o.ano AS orcamento_ano, o.revisao AS orcamento_revisao,
         (SELECT COALESCE(SUM(i.quantidade), 0) FROM orcamento_itens i WHERE i.orcamento_id = p.orcamento_id) AS pecas,
         (SELECT ROUND(COALESCE(SUM(i.largura_mm * i.altura_mm * i.quantidade), 0) / 1000000.0, 2) FROM orcamento_itens i WHERE i.orcamento_id = p.orcamento_id) AS area_m2,
         (SELECT COALESCE(SUM(b.valor_centavos), 0) FROM baixas b JOIN lancamentos l ON l.id = b.lancamento_id
            WHERE l.pedido_id = p.id AND l.tipo = 'receber' AND b.estornado = 0) AS recebido_centavos,
         (SELECT MAX(h.criado_em) FROM pedido_historico h WHERE h.pedido_id = p.id AND h.status IS NOT NULL) AS desde
  FROM pedidos p JOIN clientes c ON c.id = p.cliente_id JOIN orcamentos o ON o.id = p.orcamento_id`;

export const rotasPedidos = new Hono<AppEnv>()
  .use(exigirPermissao('pedidos'))

  .get('/', async (c) => {
    const q = z.object({ busca: z.string().trim().max(100).optional(), status: z.string().max(20).optional() }).parse(c.req.query());
    const where: string[] = [];
    const binds: unknown[] = [];
    if (q.status === 'abertos') where.push("p.status NOT IN ('concluido', 'cancelado')");
    else if (q.status) {
      where.push('p.status = ?');
      binds.push(q.status);
    }
    if (q.busca) {
      const t = `%${q.busca.replace(/[%_]/g, '')}%`;
      where.push("(c.nome LIKE ? OR p.obra_nome LIKE ? OR printf('%04d/%d', p.seq, p.ano) LIKE ?)");
      binds.push(t, t, t);
    }
    const { results } = await c.env.DB.prepare(`${SQL_PED} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.id DESC LIMIT 300`)
      .bind(...binds)
      .all<any>();
    return c.json(results.map((p) => ({ ...p, numero: numeroPedido(p) })));
  })

  .get('/:id{[0-9]+}', async (c) => {
    const id = Number(c.req.param('id'));
    const db = c.env.DB;
    const p = await db.prepare(`${SQL_PED} WHERE p.id = ?`).bind(id).first<any>();
    if (!p) throw new ErroNegocio(404, 'Pedido não encontrado.');
    const [parcelas, historico, orcamento, custos] = await Promise.all([
      db
        .prepare(
          `SELECT pp.*, l.id AS lancamento_id, l.situacao, l.pago_centavos, l.vencimento AS vencimento_financeiro
           FROM pedido_parcelas pp LEFT JOIN v_lancamentos l ON l.parcela_pedido_id = pp.id
           WHERE pp.pedido_id = ? ORDER BY pp.ordem`,
        )
        .bind(id)
        .all(),
      db.prepare('SELECT * FROM pedido_historico WHERE pedido_id = ? ORDER BY id DESC').bind(id).all(),
      carregarOrcamento(db, p.orcamento_id),
      // Custo real até agora: custos lançados na produção + contas a pagar ligadas ao pedido.
      db
        .prepare(
          `SELECT
             (SELECT COALESCE(SUM(valor_total_centavos), 0) FROM producao_custos WHERE pedido_id = ? AND removido = 0) AS producao,
             (SELECT COALESCE(SUM(valor_centavos), 0) FROM lancamentos WHERE pedido_id = ? AND tipo = 'pagar' AND cancelado = 0) AS compras`,
        )
        .bind(id, id)
        .first<{ producao: number; compras: number }>(),
    ]);
    return c.json({
      ...p, numero: numeroPedido(p), parcelas: parcelas.results, historico: historico.results, orcamento,
      custo_producao_centavos: custos!.producao, custo_compras_centavos: custos!.compras,
    });
  })

  .put('/:id{[0-9]+}', async (c) => {
    const id = Number(c.req.param('id'));
    const d = z
      .object({ previsao_entrega: dataISO, observacoes: z.string().trim().max(2000).nullish().transform((v) => v || null) })
      .strict()
      .parse(await c.req.json());
    const db = c.env.DB;
    const antes = await db.prepare('SELECT * FROM pedidos WHERE id = ?').bind(id).first();
    if (!antes) throw new ErroNegocio(404, 'Pedido não encontrado.');
    await db.batch([
      db.prepare(`UPDATE pedidos SET previsao_entrega = ?, observacoes = ?, atualizado_em = ${AGORA} WHERE id = ?`).bind(d.previsao_entrega, d.observacoes, id),
      registrarAuditoria(db, c.get('usuario'), c.req.raw, { acao: 'alterar', entidade: 'pedidos', entidadeId: id, antes, depois: d }),
    ]);
    return c.json({ ok: true });
  })

  /** Avança/volta a etapa do pedido ou registra uma anotação na linha do tempo. */
  /** O que será apagado junto com o pedido (para o aviso antes de excluir). */
  .get('/:id{[0-9]+}/exclusao', async (c) => {
    return c.json(await resumoExclusao(c.env.DB, Number(c.req.param('id'))));
  })

  /**
   * Exclui o pedido e tudo o que nasceu dele: contas a receber (com os recebimentos),
   * parcelas, histórico e custos da produção. Contas a pagar ligadas a ele são mantidas,
   * só perdem o vínculo. O orçamento volta para "enviado". Tudo fica registrado na auditoria.
   */
  .delete('/:id{[0-9]+}', async (c) => {
    const id = Number(c.req.param('id'));
    z.object({ confirmo: z.literal(true) }).parse(await c.req.json().catch(() => ({})));
    const db = c.env.DB;
    const u = c.get('usuario');
    const r = await resumoExclusao(db, id);
    verificarPermissaoExclusao(u, r);
    const { orcamento_id, snapshot, ops } = await opsExcluirPedido(db, id);
    await db.batch([
      registrarAuditoria(db, u, c.req.raw, { acao: 'excluir', entidade: 'pedidos', entidadeId: id, antes: snapshot }),
      ...ops,
      db.prepare("UPDATE orcamentos SET status = 'enviado' WHERE id = ?").bind(orcamento_id),
    ]);
    return c.json({ ok: true, orcamento_id });
  })

  .post('/:id{[0-9]+}/andamento', async (c) => {
    const id = Number(c.req.param('id'));
    const d = z
      .object({
        status: z.enum([...ETAPAS_PEDIDO, 'cancelado']).nullish(),
        anotacao: z.string().trim().max(1000).nullish().transform((v) => v || null),
      })
      .strict()
      .refine((v) => v.status || v.anotacao, 'Informe a etapa ou uma anotação')
      .parse(await c.req.json());
    const db = c.env.DB;
    const p = await db.prepare('SELECT * FROM pedidos WHERE id = ?').bind(id).first<{ status: string }>();
    if (!p) throw new ErroNegocio(404, 'Pedido não encontrado.');
    if (p.status === 'cancelado' || p.status === 'concluido') {
      if (d.status && d.status !== p.status) throw new ErroNegocio(400, 'Pedido encerrado: a etapa não pode mais ser alterada.');
    }
    if (d.status === 'cancelado' && !d.anotacao) throw new ErroNegocio(400, 'Informe o motivo do cancelamento.');
    const u = c.get('usuario');
    const ops = [];
    if (d.status && d.status !== p.status) {
      ops.push(db.prepare(`UPDATE pedidos SET status = ?, atualizado_em = ${AGORA} WHERE id = ?`).bind(d.status, id));
      ops.push(...liberarParcelas(db, id, d.status));
      // Prazo contado a partir da medição: ao concluir a medição, a previsão é recalculada.
      if (p.status === 'medicao' && d.status === 'producao') {
        const prazo = await db
          .prepare('SELECT pe.* FROM pedidos p JOIN orcamentos o ON o.id = p.orcamento_id JOIN prazos_entrega pe ON pe.id = o.prazo_entrega_id WHERE p.id = ?')
          .bind(id)
          .first<Prazo>();
        if (prazo?.a_partir === 'medicao') {
          const nova = preverEntrega(prazo, hojeBR());
          ops.push(db.prepare('UPDATE pedidos SET previsao_entrega = ? WHERE id = ?').bind(nova, id));
          ops.push(
            db
              .prepare('INSERT INTO pedido_historico (pedido_id, anotacao, usuario_id, usuario_nome) VALUES (?, ?, ?, ?)')
              .bind(id, `Previsão de entrega recalculada a partir da medição: ${nova.split('-').reverse().join('/')} (${prazo.nome}).`, u.id, u.nome),
          );
        }
      }
      if (d.status === 'cancelado') ops.push(cancelarReceberDoPedido(db, id));
      ops.push(
        registrarAuditoria(db, u, c.req.raw, { acao: 'andamento', entidade: 'pedidos', entidadeId: id, antes: { status: p.status }, depois: { status: d.status } }),
      );
    }
    ops.push(
      db
        .prepare('INSERT INTO pedido_historico (pedido_id, status, anotacao, usuario_id, usuario_nome) VALUES (?, ?, ?, ?, ?)')
        .bind(id, d.status && d.status !== p.status ? d.status : null, d.anotacao, u.id, u.nome),
    );
    await db.batch(ops);
    return c.json({ ok: true });
  });

