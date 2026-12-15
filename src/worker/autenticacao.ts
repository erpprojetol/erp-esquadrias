import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Context, MiddlewareHandler } from 'hono';
import type { AppEnv, Env, Usuario } from './tipos';
import { pode, type Modulo } from './permissoes';
import { sha256Hex, tokenAleatorio } from './lib/senha';

export class ErroAcesso extends Error {
  constructor(
    public status: 401 | 403 | 429 | 500,
    mensagem: string,
    public codigo?: string,
  ) {
    super(mensagem);
  }
}

// ---------- Sessões (cookie) ----------
export const COOKIE = '__Host-erp_sessao';
const DURACAO_H = 12; // expira após 12h sem uso
const MAX_DIAS = 7; // e no máximo 7 dias após o login

const emHoras = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

function lerCookie(req: Request, nome: string): string | null {
  const c = req.headers.get('Cookie') ?? '';
  for (const parte of c.split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nome) return v.join('=');
  }
  return null;
}

export function cookieSessao(token: string | null) {
  return token
    ? `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${DURACAO_H * 3600}`
    : `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export async function criarSessao(c: Context<AppEnv>, usuarioId: number) {
  const token = tokenAleatorio();
  await c.env.DB.prepare('INSERT INTO sessoes (token_hash, usuario_id, expira_em, ip, navegador) VALUES (?, ?, ?, ?, ?)')
    .bind(await sha256Hex(token), usuarioId, emHoras(DURACAO_H), c.req.header('CF-Connecting-IP') ?? null, (c.req.header('User-Agent') ?? '').slice(0, 200))
    .run();
  c.header('Set-Cookie', cookieSessao(token));
}

export async function encerrarSessao(c: Context<AppEnv>) {
  const token = lerCookie(c.req.raw, COOKIE);
  if (token) await c.env.DB.prepare('DELETE FROM sessoes WHERE token_hash = ?').bind(await sha256Hex(token)).run();
  c.header('Set-Cookie', cookieSessao(null));
}

/** Usuário da sessão atual (ou null). Renova a validade a cada uso, no máximo 1x por 10 min. */
export async function usuarioDaSessao(c: Context<AppEnv>): Promise<Usuario | null> {
  const token = lerCookie(c.req.raw, COOKIE);
  if (!token || token.length > 100) return null;
  const db = c.env.DB;
  const agora = new Date().toISOString();
  const s = await db
    .prepare(
      `SELECT s.id AS sessao_id, s.criada_em AS sessao_criada, s.renovada_em, u.* FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
       WHERE s.token_hash = ? AND s.expira_em > ?`,
    )
    .bind(await sha256Hex(token), agora)
    .first<Usuario & { sessao_id: number; sessao_criada: string; renovada_em: string }>();
  if (!s) return null;
  if (!s.ativo) {
    await db.prepare('DELETE FROM sessoes WHERE usuario_id = ?').bind(s.id).run();
    return null;
  }
  const limite = new Date(new Date(s.sessao_criada).getTime() + MAX_DIAS * 86_400_000).toISOString();
  if (Date.now() - new Date(s.renovada_em).getTime() > 10 * 60_000) {
    const novaExp = emHoras(DURACAO_H) < limite ? emHoras(DURACAO_H) : limite;
    await db.prepare('UPDATE sessoes SET expira_em = ?, renovada_em = ? WHERE id = ?').bind(novaExp, agora, s.sessao_id).run();
    c.header('Set-Cookie', cookieSessao(token));
  }
  const { sessao_id: _a, sessao_criada: _b, renovada_em: _c, ...usuario } = s;
  return usuario as Usuario;
}

// ---------- Cloudflare Access (opcional): só para o admin atual criar a senha ----------
const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export async function emailDoAccess(env: Env, req: Request): Promise<string | null> {
  const token = req.headers.get('Cf-Access-Jwt-Assertion');
  if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  const team = env.ACCESS_TEAM_DOMAIN.replace(/\/+$/, '');
  let set = jwksCache.get(team);
  if (!set) jwksCache.set(team, (set = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', team))));
  try {
    const { payload } = await jwtVerify(token, set, { issuer: team, audience: env.ACCESS_AUD, algorithms: ['RS256'] });
    return typeof payload.email === 'string' ? payload.email.toLowerCase() : null;
  } catch {
    return null;
  }
}

// ---------- Middlewares ----------
/** Exige sessão válida. Quem precisa trocar a senha só acessa /eu e /auth. */
export const exigirLogin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const usuario = await usuarioDaSessao(c);
  if (!usuario) throw new ErroAcesso(401, 'Sua sessão expirou. Entre novamente.', 'nao_autenticado');
  if (usuario.trocar_senha && !/^\/api\/(eu|auth\/)/.test(new URL(c.req.url).pathname))
    throw new ErroAcesso(403, 'Troque sua senha provisória para continuar.', 'trocar_senha');
  c.set('usuario', usuario);
  await next();
};

/** Bloqueia a rota se o perfil do usuário não tiver permissão no módulo. */
export function exigirPermissao(modulo: Modulo): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const escrita = !['GET', 'HEAD'].includes(c.req.method);
    if (!pode(c.get('usuario').perfil, modulo, escrita)) {
      throw new ErroAcesso(403, 'Você não tem permissão para esta ação.');
    }
    await next();
  };
}

/** Proteção contra CSRF: requisições que alteram dados precisam vir do próprio site. */
export function origemValida(req: Request): boolean {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
  const origem = req.headers.get('Origin');
  if (!origem) return false;
  return origem === new URL(req.url).origin;
}
