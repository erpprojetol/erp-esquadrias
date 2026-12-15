-- Etapa 1: usuários, perfis de acesso e trilha de auditoria.

CREATE TABLE usuarios (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  nome          TEXT    NOT NULL,
  perfil        TEXT    NOT NULL CHECK (perfil IN ('admin', 'financeiro', 'comercial', 'producao')),
  ativo         INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criado_em     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  atualizado_em TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Registro imutável de tudo que é alterado no sistema.
CREATE TABLE auditoria (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id   INTEGER REFERENCES usuarios (id),
  usuario_email TEXT   NOT NULL,
  acao         TEXT    NOT NULL,           -- criar | alterar | excluir | login_inicial ...
  entidade     TEXT    NOT NULL,           -- usuarios | pedidos | lancamentos ...
  entidade_id  TEXT,
  dados_antes  TEXT,                       -- JSON
  dados_depois TEXT,                       -- JSON
  ip           TEXT,
  criado_em    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_auditoria_entidade ON auditoria (entidade, entidade_id);
CREATE INDEX idx_auditoria_data     ON auditoria (criado_em);

-- A auditoria não pode ser alterada nem apagada, nem pelo próprio sistema.
CREATE TRIGGER auditoria_sem_update BEFORE UPDATE ON auditoria
BEGIN SELECT RAISE(ABORT, 'auditoria é somente leitura'); END;

CREATE TRIGGER auditoria_sem_delete BEFORE DELETE ON auditoria
BEGIN SELECT RAISE(ABORT, 'auditoria é somente leitura'); END;
