import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../tipos';
import { exigirPermissao } from '../autenticacao';
import { ErroNegocio } from '../lib/crud';

/** Relatório de tudo que foi lançado para uma pessoa (cliente, fornecedor ou funcionário). */

const COLUNA: Record<string, { coluna: string; tabela: string }> = {
  cliente: { coluna: 'cliente_id', tabela: 'clientes' },
  fornecedor: { coluna: 'fornecedor_id', tabela: 'fornecedores' },
  funcionario: { coluna: 'funcionario_id', tabela: 'funcionarios' },
};

export const rotasRelatorios = new Hono<AppEnv>()
  .use(exigirPermissao('financeiro'))

  /** Pessoas com lançamentos (para escolher no relatório). */
  .get('/pessoas', async (c) => {
    const db = c.env.DB;
    const [cl, fo, fu] = await Promise.all([
      db.prepare('SELECT id, nome FROM clientes ORDER BY nome').all<{ id: number; nome: string }>(),
      db.prepare('SELECT id, nome FROM fornecedores ORDER BY nome').all<{ id: number; nome: string }>(),
      db.prepare('SELECT id, nome FROM funcionarios ORDER BY nome').all<{ id: number; nome: string }>(),
    ]);
    return c.json({ cliente: cl.results, fornecedor: fo.results, funcionario: fu.results });
  })

  .get('/pessoa', async (c) => {
    const q = z
      .object({
        tipo_pessoa: z.enum(['cliente', 'fornecedor', 'funcionario']),
        id: z.coerce.number().int().positive(),
        tipo: z.enum(['pagar', 'receber', 'todos']).default('todos'),
        situacao: z.enum(['todos', 'abertos', 'liquidados']).default('todos'),
        de: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        ate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
      .parse(c.req.query());
    const db = c.env.DB;
    const ref = COLUNA[q.tipo_pessoa];
    const pessoa = await db.prepare(`SELECT * FROM ${ref.tabela} WHERE id = ?`).bind(q.id).first<Record<string, unknown>>();
    if (!pessoa) throw new ErroNegocio(404, 'Pessoa não encontrada.');
    const where = [`v.${ref.coluna} = ?`, 'v.cancelado = 0'];
    const binds: unknown[] = [q.id];
    if (q.tipo !== 'todos') { where.push('v.tipo = ?'); binds.push(q.tipo); }
    if (q.situacao === 'abertos') where.push('v.saldo_centavos > 0');
    if (q.situacao === 'liquidados') where.push('v.saldo_centavos = 0');
    if (q.de) { where.push('v.vencimento >= ?'); binds.push(q.de); }
    if (q.ate) { where.push('v.vencimento <= ?'); binds.push(q.ate); }
    const { results } = await db
      .prepare(
        `SELECT v.id, v.tipo, v.descricao, v.documento, v.parcela, v.vencimento, v.valor_centavos, v.pago_centavos, v.saldo_centavos, v.situacao,
                v.ultima_baixa, pc.nome AS categoria_nome,
                CASE WHEN p.id IS NULL THEN NULL ELSE printf('%04d/%d', p.seq, p.ano) END AS pedido_numero
         FROM v_lancamentos v
         LEFT JOIN plano_contas pc ON pc.id = v.categoria_id
         LEFT JOIN pedidos p ON p.id = v.pedido_id
         WHERE ${where.join(' AND ')}
         ORDER BY v.vencimento, v.id LIMIT 2000`,
      )
      .bind(...binds)
      .all();
    return c.json({ pessoa: { nome: pessoa.nome, documento: pessoa.documento ?? pessoa.cpf ?? null }, lancamentos: results });
  });
