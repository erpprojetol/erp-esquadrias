import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv, Usuario } from '../tipos';
import { exigirPermissao, ErroAcesso } from '../autenticacao';
import { registrarAuditoria } from '../auditoria';
import { gerarHash, senhaProvisoria, validarForcaSenha } from '../lib/senha';

const perfil = z.enum(['admin', 'financeiro', 'comercial', 'producao']);

/** Nunca devolver o hash da senha. */
const COLUNAS = `id, email, nome, perfil, ativo, trocar_senha, ultimo_acesso, criado_em, atualizado_em, comissao_percentual,
  (senha_hash IS NOT NULL) AS tem_senha`;

const novoUsuario = z.object({
  email: z.email().max(200).transform((s) => s.trim().toLowerCase()),
  nome: z.string().trim().min(2).max(120),
  perfil,
  /** Opcional: o admin define a senha. Sem ela, o sistema gera uma provisória. */
  senha: z.string().max(128).nullish(),
  trocar_senha: z.boolean().default(true),
});

const alteracaoUsuario = z
  .object({
    nome: z.string().trim().min(2).max(120).optional(),
    perfil: perfil.optional(),
    ativo: z.boolean().optional(),
    comissao_percentual: z.number().min(0).max(50).optional(),
  })
  .strict();

export const rotasUsuarios = new Hono<AppEnv>()
  .use(exigirPermissao('usuarios'))

  .get('/', async (c) => {
    const { results } = await c.env.DB.prepare(`SELECT ${COLUNAS} FROM usuarios ORDER BY nome`).all();
    return c.json(results);
  })

  /** Cria o usuário com uma senha provisória, mostrada uma única vez ao administrador. */
  .post('/', async (c) => {
    const dados = novoUsuario.parse(await c.req.json());
    const db = c.env.DB;
    const existe = await db.prepare('SELECT id FROM usuarios WHERE email = ?').bind(dados.email).first();
    if (existe) return c.json({ erro: 'Já existe um usuário com este e-mail.' }, 409);
    if (dados.senha) {
      const fraca = validarForcaSenha(dados.senha);
      if (fraca) return c.json({ erro: fraca, detalhes: [{ campo: 'senha', mensagem: fraca }] }, 400);
    }
    const senha = dados.senha || senhaProvisoria();
    const trocar = dados.senha ? (dados.trocar_senha ? 1 : 0) : 1;
    const criado = await db
      .prepare(`INSERT INTO usuarios (email, nome, perfil, senha_hash, trocar_senha) VALUES (?, ?, ?, ?, ?) RETURNING ${COLUNAS}`)
      .bind(dados.email, dados.nome, dados.perfil, await gerarHash(senha), trocar)
      .first<Usuario>();
    await registrarAuditoria(db, c.get('usuario'), c.req.raw, { acao: 'criar', entidade: 'usuarios', entidadeId: criado!.id, depois: criado }).run();
    // A senha só volta na resposta quando foi gerada pelo sistema (quem definiu já a conhece).
    return c.json({ usuario: criado, senha_provisoria: dados.senha ? null : senha }, 201);
  })

  /** Gera nova senha provisória (ex.: o usuário esqueceu a senha) e derruba as sessões dele. */
  .post('/:id{[0-9]+}/redefinir-senha', async (c) => {
    const id = Number(c.req.param('id'));
    const db = c.env.DB;
    const u = await db.prepare(`SELECT ${COLUNAS} FROM usuarios WHERE id = ?`).bind(id).first<Usuario>();
    if (!u) return c.json({ erro: 'Usuário não encontrado.' }, 404);
    const provisoria = senhaProvisoria();
    await db.batch([
      db.prepare('UPDATE usuarios SET senha_hash = ?, trocar_senha = 1 WHERE id = ?').bind(await gerarHash(provisoria), id),
      db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').bind(id),
      db.prepare('DELETE FROM tentativas_login WHERE chave = ?').bind(`email:${u.email}`),
      registrarAuditoria(db, c.get('usuario'), c.req.raw, { acao: 'redefinir_senha', entidade: 'usuarios', entidadeId: id }),
    ]);
    return c.json({ senha_provisoria: provisoria });
  })

  .patch('/:id{[0-9]+}', async (c) => {
    const id = Number(c.req.param('id'));
    const dados = alteracaoUsuario.parse(await c.req.json());
    const db = c.env.DB;
    const antes = await db.prepare(`SELECT ${COLUNAS} FROM usuarios WHERE id = ?`).bind(id).first<Usuario>();
    if (!antes) return c.json({ erro: 'Usuário não encontrado.' }, 404);

    // Nunca deixar o sistema sem um administrador ativo.
    const deixaDeSerAdminAtivo =
      antes.perfil === 'admin' && antes.ativo === 1 && (dados.ativo === false || (dados.perfil && dados.perfil !== 'admin'));
    if (deixaDeSerAdminAtivo) {
      const admins = await db.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE perfil = 'admin' AND ativo = 1").first<{ n: number }>();
      if ((admins?.n ?? 0) <= 1) throw new ErroAcesso(403, 'O sistema precisa de pelo menos um administrador ativo.');
    }

    const depois = {
      ...antes,
      nome: dados.nome ?? antes.nome,
      perfil: dados.perfil ?? antes.perfil,
      ativo: dados.ativo === undefined ? antes.ativo : dados.ativo ? 1 : 0,
      comissao_percentual: dados.comissao_percentual ?? (antes as any).comissao_percentual,
    };
    await db.batch([
      db
        .prepare("UPDATE usuarios SET nome = ?, perfil = ?, ativo = ?, comissao_percentual = ?, atualizado_em = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?")
        .bind(depois.nome, depois.perfil, depois.ativo, depois.comissao_percentual, id),
      ...(depois.ativo ? [] : [db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').bind(id)]),
      registrarAuditoria(db, c.get('usuario'), c.req.raw, { acao: 'alterar', entidade: 'usuarios', entidadeId: id, antes, depois }),
    ]);
    return c.json(await db.prepare(`SELECT ${COLUNAS} FROM usuarios WHERE id = ?`).bind(id).first());
  });
