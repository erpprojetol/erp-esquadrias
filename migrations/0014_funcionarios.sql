-- Funcionários, adiantamentos e folha de pagamento.
-- Tudo que é pago ao funcionário ou recolhido (FGTS, INSS) vira conta a pagar na categoria do setor
-- (4.01 Mão de obra de produção ou 5.01 Salários administrativos) e entra na DRE pela competência.

CREATE TABLE funcionarios (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  nome              TEXT    NOT NULL,
  cpf               TEXT    UNIQUE,                 -- só dígitos
  funcao            TEXT,
  setor             TEXT    NOT NULL DEFAULT 'producao' CHECK (setor IN ('producao', 'administrativo')),
  salario_centavos  INTEGER NOT NULL DEFAULT 0 CHECK (salario_centavos >= 0),
  admissao          TEXT,
  pix               TEXT,
  telefone          TEXT,
  observacoes       TEXT,
  ativo             INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criado_em         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  atualizado_em     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Folha fechada de um mês (uma por competência).
CREATE TABLE folhas (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  competencia      TEXT    NOT NULL UNIQUE,         -- AAAA-MM
  bruto_centavos   INTEGER NOT NULL,
  liquido_centavos INTEGER NOT NULL,
  fgts_centavos    INTEGER NOT NULL,
  inss_centavos    INTEGER NOT NULL,
  usuario_id       INTEGER REFERENCES usuarios (id),
  criado_em        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE folha_itens (
  id                     INTEGER PRIMARY KEY AUTOINCREMENT,
  folha_id               INTEGER NOT NULL REFERENCES folhas (id),
  funcionario_id         INTEGER NOT NULL REFERENCES funcionarios (id),
  bruto_centavos         INTEGER NOT NULL,          -- salário + extras do mês
  inss_centavos          INTEGER NOT NULL DEFAULT 0, -- INSS descontado do funcionário
  outros_descontos_centavos INTEGER NOT NULL DEFAULT 0,
  adiantamentos_centavos INTEGER NOT NULL DEFAULT 0,
  liquido_centavos       INTEGER NOT NULL,
  UNIQUE (folha_id, funcionario_id)
);

ALTER TABLE lancamentos ADD COLUMN funcionario_id INTEGER REFERENCES funcionarios (id);
ALTER TABLE lancamentos ADD COLUMN folha_id INTEGER REFERENCES folhas (id);
-- adiantamento | salario | fgts | inss | decimo_terceiro | ferias | rescisao | beneficio | bonus | outro
ALTER TABLE lancamentos ADD COLUMN natureza_pessoal TEXT;
CREATE INDEX idx_lanc_funcionario ON lancamentos (funcionario_id);
CREATE INDEX idx_lanc_folha ON lancamentos (folha_id);
