-- Apontamento de custos da produção: materiais e serviços consumidos em cada pedido.
-- Diferente do contas a pagar: aqui é o CONSUMO na obra (ex.: material tirado do
-- estoque, tinta, metros de perfil). Entra no custo real do pedido, não na DRE
-- (a compra em si já entra na DRE pelo contas a pagar).

CREATE TABLE producao_custos (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  pedido_id           INTEGER NOT NULL REFERENCES pedidos (id),
  data                TEXT    NOT NULL,                       -- AAAA-MM-DD
  material_id         INTEGER REFERENCES materiais (id),       -- nulo = item avulso
  descricao           TEXT    NOT NULL,
  quantidade          REAL    NOT NULL CHECK (quantidade > 0),
  unidade             TEXT    NOT NULL,                       -- m, kg, barra, m2, un, l, h...
  valor_unit_centavos INTEGER NOT NULL CHECK (valor_unit_centavos >= 0),
  valor_total_centavos INTEGER NOT NULL CHECK (valor_total_centavos >= 0),
  linha_custo         TEXT    NOT NULL CHECK (linha_custo IN ('perfis', 'vidros', 'ferragens', 'insumos', 'mao_obra', 'obra', 'comissoes', 'outros')),
  etapa               TEXT,                                   -- etapa do pedido no momento do lançamento
  observacao          TEXT,
  removido            INTEGER NOT NULL DEFAULT 0 CHECK (removido IN (0, 1)),
  usuario_id          INTEGER REFERENCES usuarios (id),
  usuario_nome        TEXT,
  criado_em           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_producao_custos_pedido ON producao_custos (pedido_id, data);
CREATE INDEX idx_producao_custos_data ON producao_custos (data);
