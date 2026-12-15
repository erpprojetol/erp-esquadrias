-- Login próprio com e-mail e senha (o Cloudflare Access deixa de ser obrigatório).

ALTER TABLE usuarios ADD COLUMN senha_hash TEXT;          -- pbkdf2_sha256$iteracoes$sal$hash
ALTER TABLE usuarios ADD COLUMN trocar_senha INTEGER NOT NULL DEFAULT 0;
ALTER TABLE usuarios ADD COLUMN ultimo_acesso TEXT;

-- Sessões: guardamos só o hash do token; o token fica apenas no cookie do navegador.
CREATE TABLE sessoes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash  TEXT    NOT NULL UNIQUE,
  usuario_id  INTEGER NOT NULL REFERENCES usuarios (id),
  criada_em   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expira_em   TEXT    NOT NULL,
  renovada_em TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ip          TEXT,
  navegador   TEXT
);
CREATE INDEX idx_sessoes_usuario ON sessoes (usuario_id);

-- Proteção contra força bruta: tentativas por e-mail e por IP.
CREATE TABLE tentativas_login (
  chave         TEXT PRIMARY KEY,                 -- "email:..." ou "ip:..."
  falhas        INTEGER NOT NULL DEFAULT 0,
  janela_inicio TEXT    NOT NULL,
  bloqueado_ate TEXT
);
