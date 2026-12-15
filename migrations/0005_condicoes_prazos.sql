-- Condições de pagamento e prazos de entrega selecionáveis.
-- Com a condição escolhida, o sistema gera as parcelas do pedido automaticamente.

CREATE TABLE condicoes_pagamento (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  nome               TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  modo               TEXT    NOT NULL CHECK (modo IN ('parcelado', 'etapas')),
  -- modo parcelado: [entrada] + N parcelas a cada X dias
  entrada            INTEGER NOT NULL DEFAULT 0 CHECK (entrada IN (0, 1)),
  entrada_percentual REAL    CHECK (entrada_percentual IS NULL OR (entrada_percentual > 0 AND entrada_percentual < 100)), -- nulo = parte igual
  parcelas           INTEGER NOT NULL DEFAULT 1 CHECK (parcelas BETWEEN 0 AND 60),
  intervalo_dias     INTEGER NOT NULL DEFAULT 30 CHECK (intervalo_dias BETWEEN 1 AND 365),
  primeira_dias      INTEGER NOT NULL DEFAULT 30 CHECK (primeira_dias BETWEEN 0 AND 365),
  -- modo etapas: % na aprovação, na entrega e após a instalação (soma 100)
  pct_aprovacao      REAL NOT NULL DEFAULT 0,
  pct_entrega        REAL NOT NULL DEFAULT 0,
  pct_instalacao     REAL NOT NULL DEFAULT 0,
  ordem              INTEGER NOT NULL DEFAULT 0,
  observacoes        TEXT,
  ativo              INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criado_em          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  atualizado_em      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE prazos_entrega (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  nome          TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  dias          INTEGER NOT NULL CHECK (dias BETWEEN 0 AND 730),
  tipo_dias     TEXT    NOT NULL CHECK (tipo_dias IN ('uteis', 'corridos')),
  a_partir      TEXT    NOT NULL CHECK (a_partir IN ('aprovacao', 'medicao')),
  ordem         INTEGER NOT NULL DEFAULT 0,
  observacoes   TEXT,
  ativo         INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criado_em     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

ALTER TABLE orcamentos ADD COLUMN condicao_pagamento_id INTEGER REFERENCES condicoes_pagamento (id);
ALTER TABLE orcamentos ADD COLUMN prazo_entrega_id INTEGER REFERENCES prazos_entrega (id);

-- ---------- Opções iniciais ----------
INSERT INTO condicoes_pagamento (nome, modo, entrada, entrada_percentual, parcelas, intervalo_dias, primeira_dias, ordem) VALUES
  ('À vista na aprovação', 'parcelado', 1, NULL, 0, 30, 0, 1),
  ('1x (30 dias)', 'parcelado', 0, NULL, 1, 30, 30, 2),
  ('2x (30/60)', 'parcelado', 0, NULL, 2, 30, 30, 3),
  ('3x (30/60/90)', 'parcelado', 0, NULL, 3, 30, 30, 4),
  ('4x', 'parcelado', 0, NULL, 4, 30, 30, 5),
  ('5x', 'parcelado', 0, NULL, 5, 30, 30, 6),
  ('6x', 'parcelado', 0, NULL, 6, 30, 30, 7),
  ('10x', 'parcelado', 0, NULL, 10, 30, 30, 8),
  ('12x', 'parcelado', 0, NULL, 12, 30, 30, 9),
  ('Entrada + 1x', 'parcelado', 1, NULL, 1, 30, 30, 10),
  ('Entrada + 2x', 'parcelado', 1, NULL, 2, 30, 30, 11),
  ('Entrada + 3x', 'parcelado', 1, NULL, 3, 30, 30, 12),
  ('Entrada + 4x', 'parcelado', 1, NULL, 4, 30, 30, 13),
  ('Entrada + 5x', 'parcelado', 1, NULL, 5, 30, 30, 14),
  ('Entrada + 9x', 'parcelado', 1, NULL, 9, 30, 30, 15),
  ('Entrada + 11x', 'parcelado', 1, NULL, 11, 30, 30, 16),
  ('Entrada 50% + 2x', 'parcelado', 1, 50, 2, 30, 30, 17);

INSERT INTO condicoes_pagamento (nome, modo, pct_aprovacao, pct_entrega, pct_instalacao, ordem) VALUES
  ('50% aprovação + 30% entrega + 20% instalação', 'etapas', 50, 30, 20, 20),
  ('50% aprovação + 50% entrega', 'etapas', 50, 50, 0, 21),
  ('50% aprovação + 50% após instalação', 'etapas', 50, 0, 50, 22),
  ('30% aprovação + 40% entrega + 30% instalação', 'etapas', 30, 40, 30, 23);

INSERT INTO prazos_entrega (nome, dias, tipo_dias, a_partir, ordem) VALUES
  ('15 dias úteis após a medição', 15, 'uteis', 'medicao', 1),
  ('20 dias úteis após a medição', 20, 'uteis', 'medicao', 2),
  ('30 dias úteis após a medição', 30, 'uteis', 'medicao', 3),
  ('45 dias úteis após a medição', 45, 'uteis', 'medicao', 4),
  ('60 dias úteis após a medição', 60, 'uteis', 'medicao', 5),
  ('30 dias corridos após a aprovação', 30, 'corridos', 'aprovacao', 6),
  ('60 dias corridos após a aprovação', 60, 'corridos', 'aprovacao', 7);

-- Padrões das configurações passam a ser seleções.
INSERT INTO configuracoes (chave, valor) VALUES
  ('condicao_padrao_id', (SELECT id FROM condicoes_pagamento WHERE nome = '50% aprovação + 30% entrega + 20% instalação')),
  ('prazo_padrao_id', (SELECT id FROM prazos_entrega WHERE nome = '30 dias úteis após a medição'));
DELETE FROM configuracoes WHERE chave IN ('condicoes_padrao', 'prazo_padrao');

-- Orçamentos em aberto recebem os padrões.
UPDATE orcamentos SET
  condicao_pagamento_id = (SELECT CAST(valor AS INTEGER) FROM configuracoes WHERE chave = 'condicao_padrao_id'),
  prazo_entrega_id = (SELECT CAST(valor AS INTEGER) FROM configuracoes WHERE chave = 'prazo_padrao_id')
WHERE status IN ('rascunho', 'enviado');
