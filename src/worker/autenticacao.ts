import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv, Env, Usuario } from './tipos';
import { pode, type Modulo } from './permissoes';
import { registrarAuditoria } from './auditoria';

export class ErroAcesso extends Error {
  constructor(public status: 401 | 403 | 500, mensagem: string) {
    super(mensagem);
  }
}

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function jwks(teamDomain: string) {
  let set = jwksCache.get(teamDomain);
  if (!set) {
    set = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', teamDomain));
    jwksCache.set(teamDomain, set);
  }
  return set;
}

const HOSTS_LOCAIS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Só libera o atalho de desenvolvimento quando TUDO indica ambiente local. */
export function ehDesenvolvimentoLocal(env: Pick<Env, 'AMBIENTE' | 'DEV_EMAIL'>, url: URL): boolean {
  return env.AMBIENTE === 'desenvolvimento' && !!env.DEV_EMAIL && HOSTS_LOCAIS.has(url.hostname);
}

/**
 * Descobre o e-mail de quem está fazendo a requisição.
 * Em produção, exige o token assinado pelo Cloudflare Access e valida
 * assinatura, emissor (sua equipe) e audiência (esta aplicação).
 */
export async function emailAutenticado(env: Env, req: Request): Promise<string> {
  const url = new URL(req.url);
  if (ehDesenvolvimentoLocal(env, url)) return env.DEV_EMAIL!.toLowerCase();

  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) {
    // Falha fechada: sem configuração, ninguém entra.
    throw new ErroAcesso(500, 'Cloudflare Access não configurado (ACCESS_TEAM_DOMAIN / ACCESS_AUD).');
  }
  const token = req.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) throw new ErroAcesso(401, 'Acesso não autenticado.');

  const teamDomain = env.ACCESS_TEAM_DOMAIN.replace(/\/+$/, '');
  try {
    const { payload } = await jwtVerify(token, jwks(teamDomain), {
      issuer: teamDomain,
      audience: env.ACCESS_AUD,
      algorithms: ['RS256'],
    });
    const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : '';
    if (!email) throw new Error('token sem e-mail');
    return email;
  } catch {
    throw new ErroAcesso(401, 'Token de acesso inválido ou expirado.');
  }
}

/** Autentica, carrega o usuário do banco e cria o primeiro admin, se for o caso. */
export const exigirLogin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const email = await emailAutenticado(c.env, c.req.raw);
  const db = c.env.DB;

  let usuario = await db.prepare('SELECT * FROM usuarios WHERE email = ?').bind(email).first<Usuario>();

  if (!usuario) {
    const adminEmail = (c.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const total = await db.prepare('SELECT COUNT(*) AS n FROM usuarios').first<{ n: number }>();
    if (total?.n === 0 && adminEmail && email === adminEmail) {
      usuario = await db
        .prepare("INSERT INTO usuarios (email, nome, perfil) VALUES (?, ?, 'admin') RETURNING *")
        .bind(email, email.split('@')[0])
        .first<Usuario>();
      if (usuario) {
        await registrarAuditoria(c.env.DB, usuario, c.req.raw, {
          acao: 'primeiro_acesso_admin',
          entidade: 'usuarios',
          entidadeId: usuario.id,
          depois: usuario,
        }).run();
      }
    }
  }

  if (!usuario) throw new ErroAcesso(403, 'Seu e-mail não está cadastrado no ERP. Peça acesso ao administrador.');
  if (!usuario.ativo) throw new ErroAcesso(403, 'Seu usuário está desativado.');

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
