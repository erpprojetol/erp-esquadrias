import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../tipos';
import { exigirPermissao } from '../autenticacao';
import { registrarAuditoria } from '../auditoria';
import type { Modulo } from '../permissoes';

export class ErroNegocio extends Error {
  constructor(public status: 400 | 403 | 404 | 409, mensagem: string) {
    super(mensagem);
  }
}

interface OpcoesCrud<S extends z.ZodType<Record<string, unknown>>> {
  tabela: string;
  modulo: Modulo;
  /** Schema dos campos editáveis (criação e edição). */
  schema: S;
  /** Colunas pesquisadas pelo campo de busca (com prefixo x.). */
  busca: string[];
  ordem: string;
  /** Colunas extras e JOINs da listagem (a tabela principal tem o apelido x). */
  colunasExtras?: string;
  joins?: string;
  /** Filtros aceitos na query string: nome do parâmetro → coluna. */
  filtros?: Record<string, string>;
  /** Mensagens amigáveis para violações de UNIQUE, por coluna. */
  unicos?: Record<string, string>;
}

const listagem = z.object({
  busca: z.string().trim().max(100).optional(),
  situacao: z.enum(['ativos', 'inativos', 'todos']).default('ativos'),
  limite: z.coerce.number().int().min(1).max(1000).default(500),
});

/**
 * Cria as rotas padrão de um cadastro:
 * GET / (lista), GET /:id, POST /, PUT /:id e PATCH /:id/ativo (inativar/reativar).
 * Toda alteração é gravada na auditoria na mesma transação.
 */
export function crud<S extends z.ZodType<Record<string, unknown>>>(op: OpcoesCrud<S>) {
  const sel = `SELECT x.*${op.colunasExtras ? ', ' + op.colunasExtras : ''} FROM ${op.tabela} x ${op.joins ?? ''}`;

  const traduzirErro = (e: unknown): never => {
    const msg = e instanceof Error ? e.message : '';
    const m = msg.match(/UNIQUE constraint failed: \w+\.(\w+)/);
    if (m) throw new ErroNegocio(409, op.unicos?.[m[1]] ?? `Já existe um registro com este ${m[1]}.`);
    if (msg.includes('FOREIGN KEY')) throw new ErroNegocio(400, 'Registro vinculado inválido.');
    throw e;
  };

  return new Hono<AppEnv>()
    .use(exigirPermissao(op.modulo))

    .get('/', async (c) => {
      const q = listagem.parse(c.req.query());
      const where: string[] = [];
      const binds: unknown[] = [];
      if (q.situacao !== 'todos') where.push(`x.ativo = ${q.situacao === 'ativos' ? 1 : 0}`);
      if (q.busca) {
        where.push('(' + op.busca.map((col) => `${col} LIKE ?`).join(' OR ') + ')');
        const termo = `%${q.busca.replace(/[%_]/g, '')}%`;
        binds.push(...op.busca.map(() => termo));
      }
      for (const [param, col] of Object.entries(op.filtros ?? {})) {
        const v = c.req.query(param);
        if (v) {
          where.push(`${col} = ?`);
          binds.push(v);
        }
      }
      const sql = `${sel} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${op.ordem} LIMIT ?`;
      const { results } = await c.env.DB.prepare(sql).bind(...binds, q.limite).all();
      return c.json(results);
    })

    .get('/:id{[0-9]+}', async (c) => {
      const r = await c.env.DB.prepare(`${sel} WHERE x.id = ?`).bind(Number(c.req.param('id'))).first();
      if (!r) throw new ErroNegocio(404, 'Registro não encontrado.');
      return c.json(r);
    })

    .post('/', async (c) => {
      const dados = await op.schema.parseAsync(await c.req.json());
      const cols = Object.keys(dados);
      const db = c.env.DB;
      let criado: Record<string, unknown> | null;
      try {
        criado = await db
          .prepare(`INSERT INTO ${op.tabela} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) RETURNING *`)
          .bind(...cols.map((k) => dados[k] ?? null))
          .first();
      } catch (e) {
        return traduzirErro(e);
      }
      await registrarAuditoria(db, c.get('usuario'), c.req.raw, {
        acao: 'criar',
        entidade: op.tabela,
        entidadeId: criado!.id as number,
        depois: criado,
      }).run();
      return c.json(criado, 201);
    })

    .put('/:id{[0-9]+}', async (c) => {
      const id = Number(c.req.param('id'));
      const db = c.env.DB;
      const antes = await db.prepare(`SELECT * FROM ${op.tabela} WHERE id = ?`).bind(id).first();
      if (!antes) throw new ErroNegocio(404, 'Registro não encontrado.');
      const dados = await op.schema.parseAsync(await c.req.json());
      const cols = Object.keys(dados);
      try {
        await db.batch([
          db
            .prepare(
              `UPDATE ${op.tabela} SET ${cols.map((k) => `${k} = ?`).join(', ')}, atualizado_em = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
            )
            .bind(...cols.map((k) => dados[k] ?? null), id),
          registrarAuditoria(db, c.get('usuario'), c.req.raw, {
            acao: 'alterar',
            entidade: op.tabela,
            entidadeId: id,
            antes,
            depois: { ...antes, ...dados },
          }),
        ]);
      } catch (e) {
        return traduzirErro(e);
      }
      return c.json(await db.prepare(`SELECT * FROM ${op.tabela} WHERE id = ?`).bind(id).first());
    })

    .patch('/:id{[0-9]+}/ativo', async (c) => {
      const id = Number(c.req.param('id'));
      const { ativo } = z.object({ ativo: z.boolean() }).parse(await c.req.json());
      const db = c.env.DB;
      const antes = await db.prepare(`SELECT * FROM ${op.tabela} WHERE id = ?`).bind(id).first();
      if (!antes) throw new ErroNegocio(404, 'Registro não encontrado.');
      await db.batch([
        db
          .prepare(`UPDATE ${op.tabela} SET ativo = ?, atualizado_em = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`)
          .bind(ativo ? 1 : 0, id),
        registrarAuditoria(db, c.get('usuario'), c.req.raw, {
          acao: ativo ? 'reativar' : 'inativar',
          entidade: op.tabela,
          entidadeId: id,
          antes,
          depois: { ...antes, ativo: ativo ? 1 : 0 },
        }),
      ]);
      return c.json({ ok: true });
    });
}
