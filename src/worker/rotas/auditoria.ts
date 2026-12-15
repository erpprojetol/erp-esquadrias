import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../tipos';
import { exigirPermissao } from '../autenticacao';

const filtro = z.object({
  entidade: z.string().max(50).optional(),
  pagina: z.coerce.number().int().min(1).max(10000).default(1),
});

const POR_PAGINA = 50;

export const rotasAuditoria = new Hono<AppEnv>()
  .use(exigirPermissao('auditoria'))
  .get('/', async (c) => {
    const { entidade, pagina } = filtro.parse(c.req.query());
    const where = entidade ? 'WHERE entidade = ?' : '';
    const binds: unknown[] = entidade ? [entidade] : [];
    const { results } = await c.env.DB.prepare(
      `SELECT * FROM auditoria ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
    )
      .bind(...binds, POR_PAGINA + 1, (pagina - 1) * POR_PAGINA)
      .all();
    return c.json({
      registros: results.slice(0, POR_PAGINA),
      pagina,
      temMais: results.length > POR_PAGINA,
    });
  });
