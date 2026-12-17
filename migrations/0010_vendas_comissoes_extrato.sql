-- 0010: aprovação online da proposta, comissões, importação de extrato (OFX) e metas de vendas.

-- Link público da proposta. Guardamos só o hash do token: quem tem o banco não consegue abrir o link.
CREATE TABLE propostas_links (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  orcamento_id       INTEGER NOT NULL REFERENCES orcamentos (id),
  token_hash         TEXT    NOT NULL UNIQUE,
  expira_em          TEXT    NOT NULL,                        -- AAAA-MM-DD (inclusive)
  revogado           INTEGER NOT NULL DEFAULT 0 CHECK (revogado IN (0, 1)),
  visualizacoes      INTEGER NOT NULL DEFAULT 0,
  visualizado_em     TEXT,
  resposta           TEXT CHECK (resposta IS NULL OR resposta IN ('aprovado', 'ajuste')),
  resposta_nome      TEXT,
  resposta_documento TEXT,
  resposta_mensagem  TEXT,
  resposta_ip        TEXT,
  respondido_em      TEXT,
  criado_por         INTEGER REFERENCES usuarios (id),
  criado_em          TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_links_orcamento ON propostas_links (orcamento_id);

-- Comissões: percentual padrão do vendedor e o percentual congelado no orçamento aprovado.
ALTER TABLE usuarios ADD COLUMN comissao_percentual REAL NOT NULL DEFAULT 0 CHECK (comissao_percentual >= 0 AND comissao_percentual <= 50);
ALTER TABLE orcamentos ADD COLUMN comissao_percentual REAL CHECK (comissao_percentual IS NULL OR (comissao_percentual >= 0 AND comissao_percentual <= 50));

-- Cada recebimento só gera comissão uma vez.
CREATE TABLE comissoes_pagas (
  baixa_id        INTEGER PRIMARY KEY REFERENCES baixas (id),
  lancamento_id   INTEGER NOT NULL REFERENCES lancamentos (id),  -- conta a pagar da comissão
  vendedor_id     INTEGER NOT NULL REFERENCES usuarios (id),
  valor_centavos  INTEGER NOT NULL,
  criado_em       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_comissoes_lanc ON comissoes_pagas (lancamento_id);

-- Linhas do extrato bancário importado (OFX). O FITID do banco evita importar duas vezes.
CREATE TABLE extrato_itens (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  conta_bancaria_id INTEGER NOT NULL REFERENCES contas_bancarias (id),
  fitid             TEXT    NOT NULL,
  data              TEXT    NOT NULL,
  valor_centavos    INTEGER NOT NULL,          -- positivo = entrada, negativo = saída
  descricao         TEXT,
  documento         TEXT,
  situacao          TEXT    NOT NULL DEFAULT 'pendente' CHECK (situacao IN ('pendente', 'conciliado', 'ignorado')),
  baixa_id          INTEGER REFERENCES baixas (id),
  usuario_id        INTEGER REFERENCES usuarios (id),
  importado_em      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  conciliado_em     TEXT,
  UNIQUE (conta_bancaria_id, fitid)
);
CREATE INDEX idx_extrato_conta ON extrato_itens (conta_bancaria_id, situacao, data);

-- Metas de vendas por mês.
CREATE TABLE metas_vendas (
  ano            INTEGER NOT NULL,
  mes            INTEGER NOT NULL CHECK (mes BETWEEN 1 AND 12),
  valor_centavos INTEGER NOT NULL CHECK (valor_centavos >= 0),
  PRIMARY KEY (ano, mes)
);
