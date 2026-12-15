-- Etapa 3: orçamentos, pedidos, parcelas e andamento.

-- Parâmetros gerais da empresa (margem padrão, validade, dados da proposta...).
CREATE TABLE configuracoes (
  chave         TEXT PRIMARY KEY,
  valor         TEXT NOT NULL,
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT INTO configuracoes (chave, valor) VALUES
  ('markup_padrao', '80'),
  ('validade_dias', '15'),
  ('condicoes_padrao', '50% de sinal na aprovação, 30% na entrega e 20% após a instalação.'),
  ('prazo_padrao', '30 dias úteis após a medição final.'),
  ('empresa_nome', 'Projetol Soluções em Esquadrias'),
  ('empresa_contato', ''),
  ('observacoes_proposta', 'Medidas sujeitas a confirmação na medição técnica. Valores válidos até a data indicada.');

CREATE TABLE orcamentos (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  ano                  INTEGER NOT NULL,
  seq                  INTEGER NOT NULL,
  revisao              INTEGER NOT NULL DEFAULT 0,
  origem_id            INTEGER REFERENCES orcamentos (id),   -- orçamento do qual foi duplicado
  cliente_id           INTEGER NOT NULL REFERENCES clientes (id),
  obra_nome            TEXT,
  obra_endereco        TEXT,
  status               TEXT NOT NULL DEFAULT 'rascunho'
                       CHECK (status IN ('rascunho', 'enviado', 'aprovado', 'recusado', 'cancelado')),
  validade             TEXT,                                 -- AAAA-MM-DD
  cor_id               INTEGER REFERENCES cores (id),        -- cor padrão dos itens
  markup_percentual    REAL NOT NULL DEFAULT 0 CHECK (markup_percentual >= 0),
  desconto_percentual  REAL NOT NULL DEFAULT 0 CHECK (desconto_percentual >= 0 AND desconto_percentual <= 100),
  frete_centavos       INTEGER NOT NULL DEFAULT 0 CHECK (frete_centavos >= 0),
  instalacao_centavos  INTEGER NOT NULL DEFAULT 0 CHECK (instalacao_centavos >= 0),
  condicoes_pagamento  TEXT,
  prazo_entrega        TEXT,
  observacoes          TEXT,          -- aparecem na proposta
  observacoes_internas TEXT,          -- só no sistema
  motivo_recusa        TEXT,
  vendedor_id          INTEGER REFERENCES usuarios (id),
  criado_em            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  atualizado_em        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (ano, seq, revisao)
);
CREATE INDEX idx_orcamentos_cliente ON orcamentos (cliente_id);
CREATE INDEX idx_orcamentos_status ON orcamentos (status);

-- Cada item guarda uma "fotografia" do cálculo (custos do momento), para que
-- mudanças futuras de preço de material não alterem orçamentos já feitos.
CREATE TABLE orcamento_itens (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  orcamento_id         INTEGER NOT NULL REFERENCES orcamentos (id),
  ordem                INTEGER NOT NULL DEFAULT 0,
  ambiente             TEXT,                                 -- Sala, Quarto 1, Fachada...
  tipologia_id         INTEGER REFERENCES tipologias (id),   -- nulo = item avulso
  descricao            TEXT NOT NULL,
  largura_mm           INTEGER,
  altura_mm            INTEGER,
  quantidade           INTEGER NOT NULL DEFAULT 1 CHECK (quantidade > 0),
  cor_id               INTEGER REFERENCES cores (id),
  custo_unit_centavos  INTEGER NOT NULL DEFAULT 0,
  markup_percentual    REAL    NOT NULL DEFAULT 0,
  preco_unit_centavos  INTEGER NOT NULL DEFAULT 0,
  preco_manual         INTEGER NOT NULL DEFAULT 0 CHECK (preco_manual IN (0, 1)),
  calculo_json         TEXT                                   -- detalhamento do consumo
);
CREATE INDEX idx_orcamento_itens ON orcamento_itens (orcamento_id, ordem);

CREATE TABLE pedidos (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  ano                 INTEGER NOT NULL,
  seq                 INTEGER NOT NULL,
  orcamento_id        INTEGER NOT NULL UNIQUE REFERENCES orcamentos (id),
  cliente_id          INTEGER NOT NULL REFERENCES clientes (id),
  obra_nome           TEXT,
  obra_endereco       TEXT,
  status              TEXT NOT NULL DEFAULT 'medicao'
                      CHECK (status IN ('medicao', 'producao', 'pronto', 'instalacao', 'concluido', 'cancelado')),
  previsao_entrega    TEXT,
  valor_total_centavos INTEGER NOT NULL,
  custo_orcado_centavos INTEGER NOT NULL,
  observacoes         TEXT,
  criado_em           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  atualizado_em       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (ano, seq)
);
CREATE INDEX idx_pedidos_status ON pedidos (status);

-- Condições de recebimento do pedido (viram contas a receber na Etapa 4).
CREATE TABLE pedido_parcelas (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  pedido_id       INTEGER NOT NULL REFERENCES pedidos (id),
  ordem           INTEGER NOT NULL DEFAULT 0,
  descricao       TEXT    NOT NULL,                -- Sinal, Na entrega, Após instalação...
  valor_centavos  INTEGER NOT NULL CHECK (valor_centavos > 0),
  vencimento      TEXT,                            -- AAAA-MM-DD (pode ficar em aberto até o evento)
  gatilho         TEXT    CHECK (gatilho IN ('data', 'aprovacao', 'entrega', 'instalacao', 'conclusao'))
);
CREATE INDEX idx_pedido_parcelas ON pedido_parcelas (pedido_id, ordem);

-- Linha do tempo do pedido (mudanças de etapa e anotações).
CREATE TABLE pedido_historico (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  pedido_id   INTEGER NOT NULL REFERENCES pedidos (id),
  status      TEXT,
  anotacao    TEXT,
  usuario_id  INTEGER REFERENCES usuarios (id),
  usuario_nome TEXT,
  criado_em   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_pedido_historico ON pedido_historico (pedido_id, id);
