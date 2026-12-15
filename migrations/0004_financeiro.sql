-- Etapa 4: financeiro (contas bancárias, plano de contas, centros de custo,
-- contas a pagar e receber, baixas, transferências e conciliação).

CREATE TABLE contas_bancarias (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  nome                  TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  tipo                  TEXT    NOT NULL CHECK (tipo IN ('corrente', 'poupanca', 'caixa', 'cartao', 'aplicacao')),
  banco                 TEXT,
  agencia               TEXT,
  numero                TEXT,
  saldo_inicial_centavos INTEGER NOT NULL DEFAULT 0,
  data_saldo_inicial    TEXT,
  observacoes           TEXT,
  ativo                 INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criado_em             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  atualizado_em         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Categorias do plano de contas. "grupo" define a linha da DRE.
CREATE TABLE plano_contas (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo        TEXT    NOT NULL UNIQUE,
  nome          TEXT    NOT NULL,
  tipo          TEXT    NOT NULL CHECK (tipo IN ('receita', 'despesa')),
  grupo         TEXT    NOT NULL CHECK (grupo IN (
                  'receita_bruta', 'deducoes', 'custo_material', 'custo_servico',
                  'despesa_pessoal', 'despesa_administrativa', 'despesa_comercial',
                  'despesa_financeira', 'receita_financeira', 'impostos_lucro', 'investimento', 'outras')),
  observacoes   TEXT,
  ativo         INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criado_em     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE centros_custo (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  nome          TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  observacoes   TEXT,
  ativo         INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
  criado_em     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Títulos a pagar e a receber.
CREATE TABLE lancamentos (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo               TEXT    NOT NULL CHECK (tipo IN ('receber', 'pagar')),
  descricao          TEXT    NOT NULL,
  cliente_id         INTEGER REFERENCES clientes (id),
  fornecedor_id      INTEGER REFERENCES fornecedores (id),
  pedido_id          INTEGER REFERENCES pedidos (id),          -- liga receita/custo à obra
  parcela_pedido_id  INTEGER UNIQUE REFERENCES pedido_parcelas (id),
  categoria_id       INTEGER REFERENCES plano_contas (id),
  centro_custo_id    INTEGER REFERENCES centros_custo (id),
  conta_bancaria_id  INTEGER REFERENCES contas_bancarias (id), -- conta prevista
  valor_centavos     INTEGER NOT NULL CHECK (valor_centavos > 0),
  vencimento         TEXT,                                      -- nulo = aguardando evento do pedido
  competencia        TEXT    NOT NULL,                          -- data do fato gerador (DRE)
  documento          TEXT,                                      -- nº da nota, boleto, recibo...
  parcela            TEXT,                                      -- "2/6"
  grupo              TEXT,                                      -- liga parcelas/recorrências
  observacoes        TEXT,
  cancelado          INTEGER NOT NULL DEFAULT 0 CHECK (cancelado IN (0, 1)),
  motivo_cancelamento TEXT,
  criado_em          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  atualizado_em      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_lanc_tipo_venc ON lancamentos (tipo, vencimento);
CREATE INDEX idx_lanc_pedido ON lancamentos (pedido_id);
CREATE INDEX idx_lanc_grupo ON lancamentos (grupo);

-- Pagamentos e recebimentos (baixas). Nunca são apagados: são estornados.
CREATE TABLE baixas (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  lancamento_id     INTEGER NOT NULL REFERENCES lancamentos (id),
  data              TEXT    NOT NULL,
  valor_centavos    INTEGER NOT NULL CHECK (valor_centavos > 0),  -- principal quitado
  juros_centavos    INTEGER NOT NULL DEFAULT 0 CHECK (juros_centavos >= 0),
  desconto_centavos INTEGER NOT NULL DEFAULT 0 CHECK (desconto_centavos >= 0),
  conta_bancaria_id INTEGER NOT NULL REFERENCES contas_bancarias (id),
  forma             TEXT    NOT NULL CHECK (forma IN ('pix', 'boleto', 'transferencia', 'dinheiro', 'cartao_credito', 'cartao_debito', 'cheque', 'outro')),
  observacao        TEXT,
  conciliado        INTEGER NOT NULL DEFAULT 0 CHECK (conciliado IN (0, 1)),
  estornado         INTEGER NOT NULL DEFAULT 0 CHECK (estornado IN (0, 1)),
  motivo_estorno    TEXT,
  usuario_id        INTEGER REFERENCES usuarios (id),
  criado_em         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_baixas_lanc ON baixas (lancamento_id);
CREATE INDEX idx_baixas_conta_data ON baixas (conta_bancaria_id, data);

CREATE TABLE transferencias (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  data             TEXT    NOT NULL,
  origem_id        INTEGER NOT NULL REFERENCES contas_bancarias (id),
  destino_id       INTEGER NOT NULL REFERENCES contas_bancarias (id),
  valor_centavos   INTEGER NOT NULL CHECK (valor_centavos > 0),
  descricao        TEXT,
  conciliado_origem  INTEGER NOT NULL DEFAULT 0,
  conciliado_destino INTEGER NOT NULL DEFAULT 0,
  estornado        INTEGER NOT NULL DEFAULT 0 CHECK (estornado IN (0, 1)),
  usuario_id       INTEGER REFERENCES usuarios (id),
  criado_em        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (origem_id <> destino_id)
);

-- Situação calculada de cada título.
CREATE VIEW v_lancamentos AS
SELECT l.*,
       COALESCE(b.pago, 0) AS pago_centavos,
       COALESCE(b.juros, 0) AS juros_centavos,
       COALESCE(b.desconto, 0) AS desconto_centavos,
       l.valor_centavos - COALESCE(b.pago, 0) AS saldo_centavos,
       b.ultima_baixa,
       CASE
         WHEN l.cancelado = 1 THEN 'cancelado'
         WHEN COALESCE(b.pago, 0) >= l.valor_centavos THEN 'pago'
         WHEN COALESCE(b.pago, 0) > 0 THEN 'parcial'
         ELSE 'aberto'
       END AS situacao
FROM lancamentos l
LEFT JOIN (
  SELECT lancamento_id, SUM(valor_centavos) AS pago, SUM(juros_centavos) AS juros,
         SUM(desconto_centavos) AS desconto, MAX(data) AS ultima_baixa
  FROM baixas WHERE estornado = 0 GROUP BY lancamento_id
) b ON b.lancamento_id = l.id;

-- ---------- Dados iniciais ----------
INSERT INTO contas_bancarias (nome, tipo) VALUES ('Caixa da empresa', 'caixa');

INSERT INTO centros_custo (nome) VALUES ('Fábrica'), ('Obras e instalação'), ('Comercial'), ('Administrativo');

INSERT INTO plano_contas (codigo, nome, tipo, grupo) VALUES
  ('1.01', 'Venda de esquadrias', 'receita', 'receita_bruta'),
  ('1.02', 'Serviços de instalação', 'receita', 'receita_bruta'),
  ('1.03', 'Assistência técnica e manutenção', 'receita', 'receita_bruta'),
  ('1.04', 'Rendimentos e juros recebidos', 'receita', 'receita_financeira'),
  ('1.09', 'Outras receitas', 'receita', 'outras'),
  ('2.01', 'Impostos sobre vendas (Simples, ISS, ICMS)', 'despesa', 'deducoes'),
  ('2.02', 'Descontos e devoluções', 'despesa', 'deducoes'),
  ('3.01', 'Perfis de alumínio', 'despesa', 'custo_material'),
  ('3.02', 'Perfis de PVC', 'despesa', 'custo_material'),
  ('3.03', 'Vidros', 'despesa', 'custo_material'),
  ('3.04', 'Ferragens e acessórios', 'despesa', 'custo_material'),
  ('3.05', 'Insumos de produção (selantes, parafusos, embalagem)', 'despesa', 'custo_material'),
  ('3.06', 'Beneficiamento terceirizado (pintura, têmpera)', 'despesa', 'custo_material'),
  ('3.07', 'Frete de compras', 'despesa', 'custo_material'),
  ('4.01', 'Mão de obra de produção (salários e encargos)', 'despesa', 'custo_servico'),
  ('4.02', 'Instalação terceirizada', 'despesa', 'custo_servico'),
  ('4.03', 'Despesas de obra (deslocamento, alimentação, pedágio)', 'despesa', 'custo_servico'),
  ('4.04', 'Comissões de venda', 'despesa', 'custo_servico'),
  ('5.01', 'Salários e encargos administrativos', 'despesa', 'despesa_pessoal'),
  ('5.02', 'Pró-labore', 'despesa', 'despesa_pessoal'),
  ('5.03', 'Benefícios (VT, VR, plano de saúde)', 'despesa', 'despesa_pessoal'),
  ('6.01', 'Aluguel', 'despesa', 'despesa_administrativa'),
  ('6.02', 'Energia elétrica', 'despesa', 'despesa_administrativa'),
  ('6.03', 'Água', 'despesa', 'despesa_administrativa'),
  ('6.04', 'Internet e telefone', 'despesa', 'despesa_administrativa'),
  ('6.05', 'Contabilidade', 'despesa', 'despesa_administrativa'),
  ('6.06', 'Sistemas e softwares', 'despesa', 'despesa_administrativa'),
  ('6.07', 'Manutenção de máquinas e ferramentas', 'despesa', 'despesa_administrativa'),
  ('6.08', 'Veículos e combustível', 'despesa', 'despesa_administrativa'),
  ('6.09', 'Material de escritório e limpeza', 'despesa', 'despesa_administrativa'),
  ('7.01', 'Marketing e publicidade', 'despesa', 'despesa_comercial'),
  ('8.01', 'Tarifas bancárias', 'despesa', 'despesa_financeira'),
  ('8.02', 'Juros e multas pagos', 'despesa', 'despesa_financeira'),
  ('8.03', 'Taxas de cartão e maquininha', 'despesa', 'despesa_financeira'),
  ('9.01', 'IRPJ e CSLL', 'despesa', 'impostos_lucro'),
  ('9.02', 'Máquinas e equipamentos', 'despesa', 'investimento'),
  ('9.03', 'Veículos (compra)', 'despesa', 'investimento'),
  ('9.09', 'Outras despesas', 'despesa', 'outras');

-- Parcelas de pedidos já aprovados viram contas a receber.
INSERT INTO lancamentos (tipo, descricao, cliente_id, pedido_id, parcela_pedido_id, categoria_id, centro_custo_id,
                         valor_centavos, vencimento, competencia, parcela)
SELECT 'receber',
       pp.descricao || ' · Pedido ' || printf('%04d/%d', p.seq, p.ano),
       p.cliente_id, p.id, pp.id,
       (SELECT id FROM plano_contas WHERE codigo = '1.01'),
       (SELECT id FROM centros_custo WHERE nome = 'Comercial'),
       pp.valor_centavos, pp.vencimento, substr(p.criado_em, 1, 10),
       (pp.ordem + 1) || '/' || (SELECT COUNT(*) FROM pedido_parcelas x WHERE x.pedido_id = p.id)
FROM pedido_parcelas pp JOIN pedidos p ON p.id = pp.pedido_id
WHERE p.status <> 'cancelado';
