-- Etapas 5 e 6: custo por pedido e DRE.

-- Em que linha do "custo por pedido" cada categoria de despesa entra,
-- para comparar com o custo orçado pela composição das tipologias.
ALTER TABLE plano_contas ADD COLUMN linha_custo TEXT
  CHECK (linha_custo IS NULL OR linha_custo IN ('perfis', 'vidros', 'ferragens', 'insumos', 'mao_obra', 'obra', 'comissoes', 'outros'));

UPDATE plano_contas SET linha_custo = 'perfis'    WHERE codigo IN ('3.01', '3.02', '3.06');
UPDATE plano_contas SET linha_custo = 'vidros'    WHERE codigo = '3.03';
UPDATE plano_contas SET linha_custo = 'ferragens' WHERE codigo = '3.04';
UPDATE plano_contas SET linha_custo = 'insumos'   WHERE codigo IN ('3.05', '3.07');
UPDATE plano_contas SET linha_custo = 'mao_obra'  WHERE codigo IN ('4.01', '4.02');
UPDATE plano_contas SET linha_custo = 'obra'      WHERE codigo = '4.03';
UPDATE plano_contas SET linha_custo = 'comissoes' WHERE codigo = '4.04';

-- Alíquota média de impostos sobre vendas, para estimar a margem real de cada obra.
INSERT INTO configuracoes (chave, valor) VALUES ('aliquota_impostos', '0');
