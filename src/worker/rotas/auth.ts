import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv, Usuario } from '../tipos';
import { criarSessao, emailDoAccess, encerrarSessao, ErroAcesso, exigirLogin, usuarioDaSessao } from '../autenticacao';
import { registrarAuditoria } from '../auditoria';
import { ErroNegocio } from '../lib/crud';
import { gerarHash, ITERACOES_PADRAO, validarForcaSenha, verificarSenha } from '../lib/senha';

const LIMITE_EMAIL = 5; // falhas por e-mail
const LIMITE_IP = 30; // falhas por IP
const JANELA_MIN = 15;
const BLOQUEIO_MIN = 15;

const email = z.email('E-mail inválido').max(200).transform((v) => v.trim().toLowerCase());
const senha = z.string().min(1, 'Informe a senha').max(128);

async function bloqueado(db: D1Database, chaves: string[]) {
  const agora = new Date().toISOString();
  const r = await db
    .prepare(`SELECT 1 FROM tentativas_login WHERE chave IN (${chaves.map(() => '?').join(',')}) AND bloqueado_ate > ? LIMIT 1`)
    .bind(...chaves, agora)
    .first();
  return !!r;
}

function registrarFalha(db: D1Database, chave: string, limite: number) {
  const agora = new Date();
  const inicioJanela = new Date(agora.getTime() - JANELA_MIN * 60_000).toISOString();
  const ate = new Date(agora.getTime() + BLOQUEIO_MIN * 60_000).toISOString();
  return db
    .prepare(
      `INSERT INTO tentativas_login (chave, falhas, janela_inicio) VALUES (?1, 1, ?2)
       ON CONFLICT (chave) DO UPDATE SET
         falhas = CASE WHEN janela_inicio < ?3 THEN 1 ELSE falhas + 1 END,
         janela_inicio = CASE WHEN janela_inicio < ?3 THEN ?2 ELSE janela_inicio END,
         bloqueado_ate = CASE WHEN (CASE WHEN janela_inicio < ?3 THEN 1 ELSE falhas + 1 END) >= ?4 THEN ?5 ELSE bloqueado_ate END`,
    )
    .bind(chave, agora.toISOString(), inicioJanela, limite, ate);
}

const publico = (u: Usuario) => ({ id: u.id, email: u.email, nome: u.nome, perfil: u.perfil });

export const rotasAuth = new Hono<AppEnv>()
  /** Estado para a tela de login: se já está logado, ou se pode criar a senha via Cloudflare Access. */
  .get('/estado', async (c) => {
    const u = await usuarioDaSessao(c);
    if (u) return c.json({ logado: true, trocar_senha: !!u.trocar_senha });
    const db = c.env.DB;
    const total = (await db.prepare('SELECT COUNT(*) AS n FROM usuarios').first<{ n: number }>())?.n ?? 0;
    const accessEmail = await emailDoAccess(c.env, c.req.raw);
    let definirSenha: string | null = null;
    if (accessEmail) {
      const sem = await db.prepare('SELECT id FROM usuarios WHERE email = ? AND ativo = 1 AND senha_hash IS NULL').bind(accessEmail).first();
      if (sem) definirSenha = accessEmail;
    }
    return c.json({ logado: false, primeiro_acesso: total === 0, definir_senha_email: definirSenha });
  })

  .post('/entrar', async (c) => {
    const d = z.object({ email, senha }).parse(await c.req.json());
    const db = c.env.DB;
    const ip = c.req.header('CF-Connecting-IP') ?? 'desconhecido';
    const chaves = [`email:${d.email}`, `ip:${ip}`];
    if (await bloqueado(db, chaves)) throw new ErroAcesso(429, `Muitas tentativas. Aguarde ${BLOQUEIO_MIN} minutos e tente de novo.`);

    const u = await db.prepare('SELECT * FROM usuarios WHERE email = ?').bind(d.email).first<Usuario & { senha_hash: string | null }>();
    const { ok, iteracoes } = await verificarSenha(d.senha, u?.senha_hash ?? null);
    if (!u || !ok || !u.ativo) {
      await db.batch([registrarFalha(db, chaves[0], LIMITE_EMAIL), registrarFalha(db, chaves[1], LIMITE_IP)]);
      throw new ErroAcesso(401, 'E-mail ou senha incorretos.');
    }
    const ops = [
      db.prepare('DELETE FROM tentativas_login WHERE chave = ?').bind(chaves[0]),
      db.prepare("UPDATE usuarios SET ultimo_acesso = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").bind(u.id),
      db.prepare('DELETE FROM sessoes WHERE expira_em < ?').bind(new Date().toISOString()),
      registrarAuditoria(db, u, c.req.raw, { acao: 'login', entidade: 'usuarios', entidadeId: u.id }),
    ];
    // Hash antigo com menos iterações: regrava com o padrão atual.
    if (iteracoes < ITERACOES_PADRAO) ops.push(db.prepare('UPDATE usuarios SET senha_hash = ? WHERE id = ?').bind(await gerarHash(d.senha), u.id));
    await db.batch(ops);
    await criarSessao(c, u.id);
    return c.json({ usuario: publico(u), trocar_senha: !!u.trocar_senha });
  })

  .post('/sair', async (c) => {
    await encerrarSessao(c);
    return c.json({ ok: true });
  })

  /** Instalação nova (nenhum usuário): cria o primeiro administrador com o ADMIN_EMAIL. */
  .post('/primeiro-acesso', async (c) => {
    const d = z.object({ email, nome: z.string().trim().min(2).max(120), senha: z.string().max(128) }).parse(await c.req.json());
    const db = c.env.DB;
    const total = (await db.prepare('SELECT COUNT(*) AS n FROM usuarios').first<{ n: number }>())?.n ?? 0;
    const admin = (c.env.ADMIN_EMAIL || '').trim().toLowerCase();
    if (total > 0 || !admin || d.email !== admin) throw new ErroAcesso(403, 'Cadastro inicial não disponível. Peça acesso ao administrador.');
    const fraca = validarForcaSenha(d.senha);
    if (fraca) throw new ErroNegocio(400, fraca);
    const u = await db
      .prepare("INSERT INTO usuarios (email, nome, perfil, senha_hash) VALUES (?, ?, 'admin', ?) RETURNING *")
      .bind(d.email, d.nome, await gerarHash(d.senha))
      .first<Usuario>();
    await registrarAuditoria(db, u!, c.req.raw, { acao: 'primeiro_acesso_admin', entidade: 'usuarios', entidadeId: u!.id }).run();
    await criarSessao(c, u!.id);
    return c.json({ usuario: publico(u!) });
  })

  /** Usuário já existente, ainda sem senha, identificado pelo Cloudflare Access: cria a senha. */
  .post('/definir-senha', async (c) => {
    const d = z.object({ senha: z.string().max(128) }).parse(await c.req.json());
    const accessEmail = await emailDoAccess(c.env, c.req.raw);
    if (!accessEmail) throw new ErroAcesso(403, 'Não foi possível confirmar sua identidade.');
    const db = c.env.DB;
    const u = await db.prepare('SELECT * FROM usuarios WHERE email = ? AND ativo = 1 AND senha_hash IS NULL').bind(accessEmail).first<Usuario>();
    if (!u) throw new ErroAcesso(403, 'Este usuário já tem senha. Use a tela de login.');
    const fraca = validarForcaSenha(d.senha);
    if (fraca) throw new ErroNegocio(400, fraca);
    await db.batch([
      db.prepare('UPDATE usuarios SET senha_hash = ?, trocar_senha = 0 WHERE id = ?').bind(await gerarHash(d.senha), u.id),
      registrarAuditoria(db, u, c.req.raw, { acao: 'definir_senha', entidade: 'usuarios', entidadeId: u.id }),
    ]);
    await criarSessao(c, u.id);
    return c.json({ usuario: publico(u) });
  })

  .post('/alterar-senha', exigirLogin, async (c) => {
    const d = z.object({ atual: senha, nova: z.string().max(128) }).parse(await c.req.json());
    const db = c.env.DB;
    const u = c.get('usuario');
    const reg = await db.prepare('SELECT senha_hash FROM usuarios WHERE id = ?').bind(u.id).first<{ senha_hash: string | null }>();
    if (!(await verificarSenha(d.atual, reg?.senha_hash ?? null)).ok) throw new ErroNegocio(400, 'A senha atual está incorreta.');
    const fraca = validarForcaSenha(d.nova);
    if (fraca) throw new ErroNegocio(400, fraca);
    if (d.nova === d.atual) throw new ErroNegocio(400, 'A nova senha precisa ser diferente da atual.');
    await db.batch([
      db.prepare('UPDATE usuarios SET senha_hash = ?, trocar_senha = 0 WHERE id = ?').bind(await gerarHash(d.nova), u.id),
      db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').bind(u.id), // derruba outras sessões
      registrarAuditoria(db, u, c.req.raw, { acao: 'alterar_senha', entidade: 'usuarios', entidadeId: u.id }),
    ]);
    await criarSessao(c, u.id);
    return c.json({ ok: true });
  });
