export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** "producao" ou "desenvolvimento". Em produção o login é sempre exigido. */
  AMBIENTE: string;
  /** Ex.: https://minhaempresa.cloudflareaccess.com */
  ACCESS_TEAM_DOMAIN: string;
  /** "Application Audience (AUD) Tag" da aplicação no Cloudflare Access. */
  ACCESS_AUD: string;
  /** E-mail que vira administrador no primeiro acesso (quando não há usuários). */
  ADMIN_EMAIL: string;
  /** Somente em desenvolvimento local (.dev.vars). Nunca configure em produção. */
  DEV_EMAIL?: string;
}

export type Perfil = 'admin' | 'financeiro' | 'comercial' | 'producao';

export interface Usuario {
  id: number;
  email: string;
  nome: string;
  perfil: Perfil;
  ativo: number;
  criado_em: string;
  atualizado_em: string;
}

export type AppEnv = {
  Bindings: Env;
  Variables: { usuario: Usuario };
};
