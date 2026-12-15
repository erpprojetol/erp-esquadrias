import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv, Usuario } from '../tipos';
import { exigirPermissao, ErroAcesso } from '../autenticacao';
import { registrarAuditoria } from '../auditoria';

const perfil = z.enum(['admin', 'financeiro', 'comercial', 'producao']);

const novoUsuario = z.object({
  email: z.email().max(200).transform((s) => s.trim().toLowerCase()),
  nome: z.string().trim().min(2).max(120),
  perfil,
});

const alteracaoUsuario = z
  .object({
    nome: z.string().trim().min(2).max(120).optional(),
    perfil: perfil.optional(),
    ativo: z.boolean().optional(),
  })
  .strict();

export const rotasUsuarios = new Hono<AppEnv>()
  .use(exigirPermissao('usuarios'))

  .get('/', async (c) => {
    const { results } = await c.env.DB.prepare('SELECT * FROM usuarios ORDER BY nome').all<Usuario>();
    return c.json(results);
  })

  .post('/', async (c) => {
    const dados = novoUsuario.parse(await c.req.json());
    const existe = await c.env.DB.prepare('SELECT id FROM usuarios WHERE email = ?').bind(dados.email).first();
    if (existe) return c.json({ erro: 'Já existe um usuário com este e-mail.' }, 409);

    const criado = await c.env.DB.prepare('INSERT INTO usuarios (email, nome, perfil) VALUES (?, ?, ?) RETURNING *')
      .bind(dados.email, dados.nome, dados.perfil)
      .first<Usuario>();
    await registrarAuditoria(c.env.DB, c.get('usuario'), c.req.raw, {
      acao: 'criar',
      entidade: 'usuarios',
      entidadeId: criado!.id,
      depois: criado,
    }).run();
    return c.json(criado, 201);
  })

  .patch('/:id{[0-9]+}', async (c) => {
    const id = Number(c.req.param('id'));
    const dados = alteracaoUsuario.parse(await c.req.json());
    const db = c.env.DB;
    const antes = await db.prepare('SELECT * FROM usuarios WHERE id = ?').bind(id).first<Usuario>();
    if (!antes) return c.json({ erro: 'Usuário não encontrado.' }, 404);

    // Nunca deixar o sistema sem um administrador ativo.
    const deixaDeSerAdminAtivo =
      antes.perfil === 'admin' && antes.ativo === 1 && (dados.ativo === false || (dados.perfil && dados.perfil !== 'admin'));
    if (deixaDeSerAdminAtivo) {
      const admins = await db
        .prepare("SELECT COUNT(*) AS n FROM usuarios WHERE perfil = 'admin' AND ativo = 1")
        .first<{ n: number }>();
      if ((admins?.n ?? 0) <= 1) throw new ErroAcesso(403, 'O sistema precisa de pelo menos um administrador ativo.');
    }

    const depois: Usuario = {
      ...antes,
      nome: dados.nome ?? antes.nome,
      perfil: dados.perfil ?? antes.perfil,
      ativo: dados.ativo === undefined ? antes.ativo : dados.ativo ? 1 : 0,
    };

    await db.batch([
      db
        .prepare(
          "UPDATE usuarios SET nome = ?, perfil = ?, ativo = ?, atualizado_em = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?",
        )
        .bind(depois.nome, depois.perfil, depois.ativo, id),
      registrarAuditoria(db, c.get('usuario'), c.req.raw, {
        acao: 'alterar',
        entidade: 'usuarios',
        entidadeId: id,
        antes,
        depois,
      }),
    ]);
    const atualizado = await db.prepare('SELECT * FROM usuarios WHERE id = ?').bind(id).first<Usuario>();
    return c.json(atualizado);
  });
