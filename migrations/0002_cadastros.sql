-- Etapa 2: cadastros (clientes, fornecedores, linhas, cores, materiais e tipologias).
-- Dinheiro sempre em centavos (INTEGER). Medidas em milímetros.
-- Nada é apagado: registros são inativados (ativo = 0) para preservar o histórico.

CREATE TABLE clientes (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo_pessoa    TEXT    NOT NULL CHECK (tipo_pessoa IN ('F', 'J')),
  nome           TEXT    NOT NULL,                 -- nome completo ou razão social
  nome_fantasia  TEXT,
  documento      TEXT    UNIQUE,                   -- CPF ou CNPJ, sem pontuação
  inscricao_estadual TEXT,
  email          TEXT,
  telefone       TEXT,
  whatsapp       TEXT,
  cep            TEXT,
  logradouro     TEXT,
  numero         TEXT,
  complemento    TEXT,
  bairro         TEXT,
  cidade         TEXT,
  uf             TEXT,
  observacoes    TEXT,
  ativo          INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criado_em      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  atualizado_em  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_clientes_nome ON clientes (nome);

CREATE TABLE fornecedores (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo_pessoa    TEXT    NOT NULL CHECK (tipo_pessoa IN ('F', 'J')),
  nome           TEXT    NOT NULL,
  nome_fantasia  TEXT,
  documento      TEXT    UNIQUE,
  inscricao_estadual TEXT,
  categoria      TEXT,                             -- perfis, vidros, ferragens, serviços...
  contato        TEXT,
  email          TEXT,
  telefone       TEXT,
  whatsapp       TEXT,
  cep            TEXT,
  logradouro     TEXT,
  numero         TEXT,
  complemento    TEXT,
  bairro         TEXT,
  cidade         TEXT,
  uf             TEXT,
  observacoes    TEXT,
  ativo          INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criado_em      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  atualizado_em  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_fornecedores_nome ON fornecedores (nome);

-- Linhas de produto (ex.: Suprema, Gold, Linha 25, PVC Premium...)
CREATE TABLE linhas (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  nome           TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  material_base  TEXT    NOT NULL CHECK (material_base IN ('aluminio', 'pvc', 'aco', 'madeira', 'vidro', 'outro')),
  fabricante     TEXT,
  observacoes    TEXT,
  ativo          INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criado_em      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  atualizado_em  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Cores e acabamentos (anodizado, pintura eletrostática, PVC branco, madeirado...)
CREATE TABLE cores (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  nome           TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  tipo           TEXT    NOT NULL CHECK (tipo IN ('natural', 'anodizado', 'pintura', 'pvc', 'laminado', 'outro')),
  acrescimo_percentual REAL NOT NULL DEFAULT 0 CHECK (acrescimo_percentual >= 0),
  observacoes    TEXT,
  ativo          INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criado_em      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  atualizado_em  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE materiais (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo               TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  descricao            TEXT    NOT NULL,
  categoria            TEXT    NOT NULL CHECK (categoria IN ('perfil', 'vidro', 'ferragem', 'acessorio', 'componente', 'insumo', 'servico')),
  material_base        TEXT    NOT NULL CHECK (material_base IN ('aluminio', 'pvc', 'aco', 'madeira', 'vidro', 'outro')),
  linha_id             INTEGER REFERENCES linhas (id),
  fornecedor_id        INTEGER REFERENCES fornecedores (id),
  codigo_fornecedor    TEXT,
  unidade_compra       TEXT    NOT NULL CHECK (unidade_compra IN ('kg', 'barra', 'm', 'm2', 'un', 'par', 'cx', 'kit')),
  custo_centavos       INTEGER NOT NULL DEFAULT 0 CHECK (custo_centavos >= 0),  -- por unidade de compra
  peso_kg_m            REAL    CHECK (peso_kg_m IS NULL OR peso_kg_m > 0),     -- perfis
  comprimento_barra_mm INTEGER CHECK (comprimento_barra_mm IS NULL OR comprimento_barra_mm > 0),
  espessura_mm         REAL    CHECK (espessura_mm IS NULL OR espessura_mm > 0), -- vidros e chapas
  estoque_minimo       REAL,
  observacoes          TEXT,
  ativo                INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criado_em            TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  atualizado_em        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_materiais_categoria ON materiais (categoria);
CREATE INDEX idx_materiais_linha ON materiais (linha_id);

-- Tipologias: modelos de esquadria com a composição calculada por fórmulas.
CREATE TABLE tipologias (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo          TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  nome            TEXT    NOT NULL,
  linha_id        INTEGER REFERENCES linhas (id),
  abertura        TEXT    NOT NULL CHECK (abertura IN ('correr', 'maxim_ar', 'giro', 'pivotante', 'basculante', 'fixo', 'camarao', 'guilhotina', 'outro')),
  folhas          INTEGER NOT NULL DEFAULT 1 CHECK (folhas BETWEEN 1 AND 20),
  largura_min_mm  INTEGER,
  largura_max_mm  INTEGER,
  altura_min_mm   INTEGER,
  altura_max_mm   INTEGER,
  mao_obra_centavos INTEGER NOT NULL DEFAULT 0 CHECK (mao_obra_centavos >= 0), -- por peça
  observacoes     TEXT,
  ativo           INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criado_em       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  atualizado_em   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Cada item: quantas peças, e (para perfis/vidros) as medidas de corte.
-- Fórmulas usam L (largura, mm), A (altura, mm) e F (folhas).
CREATE TABLE tipologia_itens (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  tipologia_id        INTEGER NOT NULL REFERENCES tipologias (id),
  ordem               INTEGER NOT NULL DEFAULT 0,
  posicao             TEXT,                 -- ex.: "Marco superior", "Folha móvel"
  material_id         INTEGER NOT NULL REFERENCES materiais (id),
  qtd_formula         TEXT    NOT NULL DEFAULT '1',
  comprimento_formula TEXT,                 -- mm (perfis: corte; vidros: altura)
  largura_formula     TEXT,                 -- mm (vidros)
  perda_percentual    REAL    NOT NULL DEFAULT 0 CHECK (perda_percentual >= 0 AND perda_percentual <= 100)
);
CREATE INDEX idx_tipologia_itens ON tipologia_itens (tipologia_id, ordem);
