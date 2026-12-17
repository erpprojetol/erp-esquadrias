-- Dados da empresa que aparecem no cabeçalho da proposta (podem ser alterados em Configurações → Padrões).
INSERT OR IGNORE INTO configuracoes (chave, valor) VALUES
  ('empresa_razao_social', 'Projetol Esquadrias de Aluminio LTDA'),
  ('empresa_cnpj', '62.878.494/0001-69'),
  ('empresa_ie', '91175975-60'),
  ('empresa_endereco', ''),
  ('empresa_telefone', ''),
  ('empresa_email', '');
-- Nome fantasia, só se ainda estiver com o texto inicial do sistema.
UPDATE configuracoes SET valor = 'Projetol Esquadrias' WHERE chave = 'empresa_nome' AND valor = 'Projetol Soluções em Esquadrias';
