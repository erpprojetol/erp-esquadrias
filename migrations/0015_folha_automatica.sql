-- Folha automática: o salário de cada funcionário nasce sozinho todo mês no contas a pagar,
-- os vales do mês abatem dele, e o PDF de recibos do contador corrige os valores.
ALTER TABLE funcionarios ADD COLUMN dia_pagamento INTEGER;      -- nulo = 5º dia útil do mês seguinte
ALTER TABLE funcionarios ADD COLUMN codigo_folha TEXT;          -- código do funcionário na folha do contador
-- De onde veio a conta de salário/FGTS/INSS: automatico (o sistema recalcula), recibo (veio do PDF), manual (alterada à mão).
ALTER TABLE lancamentos ADD COLUMN origem_pessoal TEXT;
CREATE INDEX idx_lanc_func_comp ON lancamentos (funcionario_id, natureza_pessoal, competencia);
CREATE INDEX idx_lanc_natureza_comp ON lancamentos (natureza_pessoal, competencia);
