import type { Usuario } from '../tipos';
import { pode } from '../permissoes';
import { ErroNegocio } from './crud';

/** Contas a receber nascidas do pedido (pelo vínculo direto ou pelas parcelas). Usa o id duas vezes. */
export const SQL_RECEBER_DO_PEDIDO = `tipo = 'receber' AND (pedido_id = ? OR parcela_pedido_id IN (SELECT id FROM pedido_parcelas WHERE pedido_id = ?))`;

export type ResumoExclusao = Awaited<ReturnType<typeof resumoExclusao>>;

/** Quem pode excluir: escrita em pedidos; se houver contas a receber, também no financeiro. */
export function verificarPermissaoExclusao(u: Usuario, r: ResumoExclusao) {
  if (!pode(u.perfil, 'pedidos', true)) throw new ErroNegocio(403, 'Sem permissão para excluir pedidos.');
  if (r.receber.quantidade > 0 && !pode(u.perfil, 'financeiro', true))
    throw new ErroNegocio(403, 'Este pedido tem contas a receber. Só quem tem acesso ao financeiro pode excluí-lo.');
}

/**
 * Comandos que apagam o pedido e o que nasceu dele: contas a receber (com os recebimentos),
 * parcelas, histórico e custos da produção. Contas a pagar ligadas ficam, só sem o vínculo.
 * Devolve também uma cópia de tudo, para a auditoria.
 */
export async function opsExcluirPedido(db: D1Database, id: number) {
  const pedido = await db.prepare('SELECT * FROM pedidos WHERE id = ?').bind(id).first<any>();
  if (!pedido) throw new ErroNegocio(404, 'Pedido não encontrado.');
  const [parcelas, lancs, baixas, apont] = await Promise.all([
    db.prepare('SELECT * FROM pedido_parcelas WHERE pedido_id = ?').bind(id).all(),
    db.prepare(`SELECT * FROM lancamentos WHERE ${SQL_RECEBER_DO_PEDIDO}`).bind(id, id).all(),
    db.prepare(`SELECT * FROM baixas WHERE lancamento_id IN (SELECT id FROM lancamentos WHERE ${SQL_RECEBER_DO_PEDIDO})`).bind(id, id).all(),
    db.prepare('SELECT * FROM producao_custos WHERE pedido_id = ?').bind(id).all(),
  ]);
  const lancIds = `SELECT id FROM lancamentos WHERE ${SQL_RECEBER_DO_PEDIDO}`;
  return {
    orcamento_id: pedido.orcamento_id as number,
    snapshot: { pedido, parcelas: parcelas.results, lancamentos: lancs.results, baixas: baixas.results, custos_producao: apont.results },
    ops: [
      db.prepare(`DELETE FROM comissoes_pagas WHERE baixa_id IN (SELECT id FROM baixas WHERE lancamento_id IN (${lancIds}))`).bind(id, id),
      db.prepare(`UPDATE extrato_itens SET baixa_id = NULL, situacao = 'pendente', conciliado_em = NULL WHERE baixa_id IN (SELECT id FROM baixas WHERE lancamento_id IN (${lancIds}))`).bind(id, id),
      db.prepare(`DELETE FROM baixas WHERE lancamento_id IN (${lancIds})`).bind(id, id),
      db.prepare(`DELETE FROM lancamentos WHERE ${SQL_RECEBER_DO_PEDIDO}`).bind(id, id),
      db.prepare('UPDATE lancamentos SET pedido_id = NULL WHERE pedido_id = ?').bind(id),
      db.prepare('DELETE FROM producao_custos WHERE pedido_id = ?').bind(id),
      db.prepare('DELETE FROM pedido_historico WHERE pedido_id = ?').bind(id),
      db.prepare('DELETE FROM pedido_parcelas WHERE pedido_id = ?').bind(id),
      db.prepare('DELETE FROM pedidos WHERE id = ?').bind(id),
    ],
  };
}

export async function resumoExclusao(db: D1Database, id: number) {
  const pedido = await db
    .prepare("SELECT p.id, printf('%04d/%d', p.seq, p.ano) AS numero, c.nome AS cliente_nome FROM pedidos p JOIN clientes c ON c.id = p.cliente_id WHERE p.id = ?")
    .bind(id)
    .first<{ id: number; numero: string; cliente_nome: string }>();
  if (!pedido) throw new ErroNegocio(404, 'Pedido não encontrado.');
  const [rec, baixas, pagar, apont] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(valor_centavos), 0) AS total FROM lancamentos WHERE ${SQL_RECEBER_DO_PEDIDO}`).bind(id, id).first<{ n: number; total: number }>(),
    db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN estornado = 0 THEN valor_centavos END), 0) AS total FROM baixas WHERE lancamento_id IN (SELECT id FROM lancamentos WHERE ${SQL_RECEBER_DO_PEDIDO})`).bind(id, id).first<{ n: number; total: number }>(),
    db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(valor_centavos), 0) AS total FROM lancamentos WHERE tipo = 'pagar' AND pedido_id = ?").bind(id).first<{ n: number; total: number }>(),
    db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(valor_total_centavos), 0) AS total FROM producao_custos WHERE pedido_id = ? AND removido = 0').bind(id).first<{ n: number; total: number }>(),
  ]);
  return {
    pedido,
    receber: { quantidade: rec!.n, total_centavos: rec!.total },
    recebimentos: { quantidade: baixas!.n, total_centavos: baixas!.total },
    pagar_vinculado: { quantidade: pagar!.n, total_centavos: pagar!.total },
    custos_producao: { quantidade: apont!.n, total_centavos: apont!.total },
  };
}
