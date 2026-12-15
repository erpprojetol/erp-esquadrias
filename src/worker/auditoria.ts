import type { Usuario } from './tipos';

interface Registro {
  acao: string;
  entidade: string;
  entidadeId?: string | number | null;
  antes?: unknown;
  depois?: unknown;
}

/**
 * Prepara o INSERT de auditoria. Devolve o statement (sem executar) para
 * que ele possa ir no mesmo db.batch() da alteração: ou grava os dois, ou nenhum.
 */
export function registrarAuditoria(db: D1Database, usuario: Usuario, req: Request, r: Registro) {
  return db
    .prepare(
      `INSERT INTO auditoria (usuario_id, usuario_email, acao, entidade, entidade_id, dados_antes, dados_depois, ip)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      usuario.id,
      usuario.email,
      r.acao,
      r.entidade,
      r.entidadeId == null ? null : String(r.entidadeId),
      r.antes === undefined ? null : JSON.stringify(r.antes),
      r.depois === undefined ? null : JSON.stringify(r.depois),
      req.headers.get('CF-Connecting-IP'),
    );
}
