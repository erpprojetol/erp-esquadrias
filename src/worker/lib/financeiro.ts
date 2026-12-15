import { hojeBR } from './datas';

/**
 * Integração pedidos → financeiro.
 * Cada parcela do pedido é um título a receber. Parcelas que dependem de um
 * evento (entrega, instalação, conclusão) ficam sem vencimento até o evento.
 */

/** Gatilhos liberados quando o pedido entra em cada etapa. */
const LIBERA: Record<string, string[]> = {
  instalacao: ['entrega'],
  concluido: ['entrega', 'instalacao', 'conclusao'],
};

export function receberDasParcelas(db: D1Database, pedidoId: number) {
  return db
    .prepare(
      `INSERT INTO lancamentos (tipo, descricao, cliente_id, pedido_id, parcela_pedido_id, categoria_id, centro_custo_id,
                                valor_centavos, vencimento, competencia, parcela)
       SELECT 'receber', pp.descricao || ' · Pedido ' || printf('%04d/%d', p.seq, p.ano), p.cliente_id, p.id, pp.id,
              (SELECT id FROM plano_contas WHERE codigo = '1.01'),
              (SELECT id FROM centros_custo WHERE nome = 'Comercial'),
              pp.valor_centavos, pp.vencimento, ?,
              (pp.ordem + 1) || '/' || (SELECT COUNT(*) FROM pedido_parcelas x WHERE x.pedido_id = p.id)
       FROM pedido_parcelas pp JOIN pedidos p ON p.id = pp.pedido_id
       WHERE p.id = ? AND NOT EXISTS (SELECT 1 FROM lancamentos l WHERE l.parcela_pedido_id = pp.id)`,
    )
    .bind(hojeBR(), pedidoId);
}

/** Ao mudar de etapa, as parcelas que dependiam do evento passam a vencer hoje. */
export function liberarParcelas(db: D1Database, pedidoId: number, novoStatus: string) {
  const gatilhos = LIBERA[novoStatus];
  if (!gatilhos) return [];
  const marcas = gatilhos.map(() => '?').join(',');
  const hoje = hojeBR();
  return [
    db
      .prepare(
        `UPDATE lancamentos SET vencimento = ?, atualizado_em = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE vencimento IS NULL AND cancelado = 0 AND parcela_pedido_id IN (
           SELECT id FROM pedido_parcelas WHERE pedido_id = ? AND vencimento IS NULL AND gatilho IN (${marcas}))`,
      )
      .bind(hoje, pedidoId, ...gatilhos),
    db
      .prepare(`UPDATE pedido_parcelas SET vencimento = ? WHERE pedido_id = ? AND vencimento IS NULL AND gatilho IN (${marcas})`)
      .bind(hoje, pedidoId, ...gatilhos),
  ];
}

/** Pedido cancelado: títulos a receber sem nenhum recebimento são cancelados. */
export function cancelarReceberDoPedido(db: D1Database, pedidoId: number) {
  return db
    .prepare(
      `UPDATE lancamentos SET cancelado = 1, motivo_cancelamento = 'Pedido cancelado', atualizado_em = strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE pedido_id = ? AND tipo = 'receber' AND cancelado = 0
         AND NOT EXISTS (SELECT 1 FROM baixas b WHERE b.lancamento_id = lancamentos.id AND b.estornado = 0)`,
    )
    .bind(pedidoId);
}

/** Saldo de cada conta: inicial + recebimentos − pagamentos ± transferências. */
export const SQL_SALDOS = `
  SELECT c.id, c.nome, c.tipo, c.ativo, c.saldo_inicial_centavos,
    c.saldo_inicial_centavos
    + COALESCE((SELECT SUM(CASE WHEN l.tipo = 'receber' THEN b.valor_centavos + b.juros_centavos - b.desconto_centavos
                                ELSE -(b.valor_centavos + b.juros_centavos - b.desconto_centavos) END)
                FROM baixas b JOIN lancamentos l ON l.id = b.lancamento_id
                WHERE b.conta_bancaria_id = c.id AND b.estornado = 0 AND b.data <= ?1), 0)
    + COALESCE((SELECT SUM(valor_centavos) FROM transferencias WHERE destino_id = c.id AND estornado = 0 AND data <= ?1), 0)
    - COALESCE((SELECT SUM(valor_centavos) FROM transferencias WHERE origem_id = c.id AND estornado = 0 AND data <= ?1), 0)
    AS saldo_centavos
  FROM contas_bancarias c`;
