import { Hono } from 'hono';
import type { AppEnv } from '../tipos';
import { exigirPermissao } from '../autenticacao';
import { registrarAuditoria } from '../auditoria';
import { ErroNegocio } from '../lib/crud';
import { pode } from '../permissoes';

/**
 * Lixeira: pedidos e orçamentos excluídos podem ser restaurados a partir da cópia
 * guardada na auditoria no momento da exclusão (com os mesmos números e ids).
 */

type Linha = Record<string, unknown>;

interface CopiaPedido {
  pedido: Linha & { id: number; orcamento_id: number; cliente_id: number; seq: number; ano: number; valor_total_centavos: number };
  parcelas: Linha[];
  lancamentos: Linha[];
  baixas: Linha[];
  custos_producao: Linha[];
}
interface CopiaOrcamento {
  orcamento: Linha & { id: number; cliente_id: number; seq: number; ano: number; revisao: number };
  itens: Linha[];
  pedido: CopiaPedido | null;
}

const COLUNA = /^[a-z_][a-z0-9_]*$/;

/** INSERT com as colunas da própria cópia (mesmo id de antes). */
function inserir(db: D1Database, tabela: string, r: Linha) {
  const cols = Object.keys(r).filter((k) => COLUNA.test(k));
  return db.prepare(`INSERT INTO ${tabela} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).bind(...cols.map((k) => r[k] ?? null));
}

const numero = (r: { seq: number; ano: number; revisao?: number }) => `${String(r.seq).padStart(4, '0')}/${r.ano}${r.revisao ? `-R${r.revisao}` : ''}`;

async function lerRegistro(db: D1Database, id: number) {
  const a = await db
    .prepare("SELECT * FROM auditoria WHERE id = ? AND acao = 'excluir' AND entidade IN ('pedidos', 'orcamentos')")
    .bind(id)
    .first<{ id: number; entidade: string; entidade_id: string; dados_antes: string; usuario_email: string; criado_em: string }>();
  if (!a) throw new ErroNegocio(404, 'Registro de exclusão não encontrado.');
  return { ...a, copia: JSON.parse(a.dados_antes) as CopiaPedido | CopiaOrcamento };
}

export const rotasLixeira = new Hono<AppEnv>()
  .use(exigirPermissao('pedidos'))

  .get('/', async (c) => {
    const db = c.env.DB;
    const { results } = await db
      .prepare(
        "SELECT id, entidade, entidade_id, dados_antes, usuario_email, criado_em FROM auditoria WHERE acao = 'excluir' AND entidade IN ('pedidos', 'orcamentos') ORDER BY id DESC LIMIT 100",
      )
      .all<{ id: number; entidade: string; entidade_id: string; dados_antes: string; usuario_email: string; criado_em: string }>();
    const itens = [];
    for (const a of results) {
      let copia: CopiaPedido | CopiaOrcamento;
      try {
        copia = JSON.parse(a.dados_antes);
      } catch {
        continue;
      }
      const ehPedido = a.entidade === 'pedidos';
      const ped = ehPedido ? (copia as CopiaPedido) : (copia as CopiaOrcamento).pedido;
      const orc = ehPedido ? null : (copia as CopiaOrcamento).orcamento;
      const clienteId = ped?.pedido.cliente_id ?? orc?.cliente_id;
      const existe = ehPedido
        ? await db.prepare('SELECT id FROM pedidos WHERE id = ?').bind(ped!.pedido.id).first()
        : await db.prepare('SELECT id FROM orcamentos WHERE id = ?').bind(orc!.id).first();
      const cliente = clienteId ? await db.prepare('SELECT nome FROM clientes WHERE id = ?').bind(clienteId).first<{ nome: string }>() : null;
      itens.push({
        auditoria_id: a.id,
        tipo: ehPedido ? 'pedido' : 'orcamento',
        numero: ehPedido ? numero(ped!.pedido) : numero(orc!),
        pedido_numero: ped ? numero(ped.pedido) : null,
        cliente_nome: cliente?.nome ?? '—',
        obra_nome: (ped?.pedido.obra_nome ?? orc?.obra_nome ?? null) as string | null,
        valor_centavos: ped?.pedido.valor_total_centavos ?? null,
        contas_receber: ped?.lancamentos.length ?? 0,
        recebimentos: ped?.baixas.length ?? 0,
        excluido_em: a.criado_em,
        excluido_por: a.usuario_email,
        restaurado: !!existe,
      });
    }
    return c.json(itens);
  })

  .post('/:id{[0-9]+}/restaurar', async (c) => {
    const db = c.env.DB;
    const u = c.get('usuario');
    const reg = await lerRegistro(db, Number(c.req.param('id')));
    const ehPedido = reg.entidade === 'pedidos';
    const orcCopia = ehPedido ? null : (reg.copia as CopiaOrcamento);
    const ped = ehPedido ? (reg.copia as CopiaPedido) : orcCopia!.pedido;
    if (!pode(u.perfil, 'pedidos', true)) throw new ErroNegocio(403, 'Sem permissão para restaurar.');
    if (ped?.lancamentos.length && !pode(u.perfil, 'financeiro', true))
      throw new ErroNegocio(403, 'Este pedido tinha contas a receber. Só quem tem acesso ao financeiro pode restaurá-lo.');

    const ops: D1PreparedStatement[] = [];
    const avisos: string[] = [];
    if (orcCopia) {
      const o = orcCopia.orcamento;
      if (await db.prepare('SELECT id FROM orcamentos WHERE id = ?').bind(o.id).first()) throw new ErroNegocio(400, 'Este orçamento já foi restaurado.');
      // Se o número foi usado por um orçamento novo depois da exclusão, recebe o próximo número livre.
      let seqOrc = o.seq;
      if (await db.prepare('SELECT id FROM orcamentos WHERE ano = ? AND seq = ? AND revisao = ?').bind(o.ano, o.seq, o.revisao).first()) {
        seqOrc = (await db.prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM orcamentos WHERE ano = ?').bind(o.ano).first<{ n: number }>())!.n;
        avisos.push(`O número ${numero(o)} já estava em uso; o orçamento voltou como ${numero({ ...o, seq: seqOrc, revisao: 0 })}.`);
      }
      ops.push(inserir(db, 'orcamentos', { ...o, origem_id: null, seq: seqOrc, revisao: seqOrc === o.seq ? o.revisao : 0 }));
      for (const i of orcCopia.itens) ops.push(inserir(db, 'orcamento_itens', i));
    }
    if (ped) {
      const p = ped.pedido;
      if (await db.prepare('SELECT id FROM pedidos WHERE id = ?').bind(p.id).first()) throw new ErroNegocio(400, 'Este pedido já foi restaurado.');
      let seqPed = p.seq;
      if (await db.prepare('SELECT id FROM pedidos WHERE ano = ? AND seq = ?').bind(p.ano, p.seq).first()) {
        seqPed = (await db.prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM pedidos WHERE ano = ?').bind(p.ano).first<{ n: number }>())!.n;
        avisos.push(`O número ${numero(p)} já estava em uso por um pedido novo; o pedido voltou como ${numero({ ...p, seq: seqPed })}.`);
      }
      if (ehPedido) {
        const orc = await db.prepare('SELECT id FROM orcamentos WHERE id = ?').bind(p.orcamento_id).first();
        if (!orc) throw new ErroNegocio(400, 'O orçamento deste pedido também foi excluído. Restaure o orçamento (ele traz o pedido junto).');
        if (await db.prepare('SELECT id FROM pedidos WHERE orcamento_id = ?').bind(p.orcamento_id).first())
          throw new ErroNegocio(400, 'O orçamento deste pedido já foi aprovado de novo e tem outro pedido.');
      }
      ops.push(inserir(db, 'pedidos', { ...p, seq: seqPed }));
      for (const r of ped.parcelas) ops.push(inserir(db, 'pedido_parcelas', r));
      for (const r of ped.lancamentos) ops.push(inserir(db, 'lancamentos', r));
      for (const r of ped.baixas) ops.push(inserir(db, 'baixas', r));
      for (const r of ped.custos_producao) ops.push(inserir(db, 'producao_custos', r));
      ops.push(db.prepare("UPDATE orcamentos SET status = 'aprovado' WHERE id = ?").bind(p.orcamento_id));
      ops.push(
        db
          .prepare('INSERT INTO pedido_historico (pedido_id, status, anotacao, usuario_id, usuario_nome) VALUES (?, ?, ?, ?, ?)')
          .bind(p.id, p.status, `Pedido restaurado após exclusão em ${new Date(reg.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.${avisos.length ? ' ' + avisos.join(' ') : ''}`, u.id, u.nome),
      );
    }
    ops.push(registrarAuditoria(db, u, c.req.raw, { acao: 'restaurar', entidade: reg.entidade, entidadeId: reg.entidade_id, depois: { auditoria_exclusao: reg.id } }));
    await db.batch(ops);
    return c.json({ ok: true, avisos, pedido_id: ped?.pedido.id ?? null, orcamento_id: orcCopia?.orcamento.id ?? ped?.pedido.orcamento_id ?? null });
  });
