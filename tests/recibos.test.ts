import { describe, expect, it } from 'vitest';
import { agruparLinhas, lerRecibos, normalizarNome, type Texto } from '../src/client/recibos';

/** Monta uma página com o layout do "Recibo de Pagamento" (dados fictícios). */
function pagina(linhas: [number, string][][]): Texto[] {
  const itens: Texto[] = [];
  linhas.forEach((l, i) => l.forEach(([x, s]) => itens.push({ s, x, y: 800 - i * 10 })));
  return itens;
}
const via = (codigo: string, nome: string, vale: string): [number, string][][] => [
  [[7, 'EMPRESA EXEMPLO LTDA']],
  [[7, 'CNPJ:'], [46, '11.222.333/0001-81'], [429, 'Folha'], [460, 'Mensal']],
  [[276, 'Mensalista'], [413, 'Outubro'], [455, 'de'], [470, '2026']],
  [[18, 'Código'], [50, 'Nome do Funcionário'], [365, 'CBO'], [417, 'Departamento']],
  [[20, codigo], [50, nome], [354, '724315'], [428, '2']],
  [[50, 'SERRALHEIRO'], [357, 'Admissão:'], [439, '01/08/2026']],
  [[6, 'Código'], [131, 'Descrição'], [282, 'Referência'], [358, 'Vencimentos'], [439, 'Descontos']],
  [[25, '1'], [37, 'SALARIO'], [304, '220:00'], [371, '2.800,00']],
  [[14, '480'], [37, 'DESC AUTORIZADO OUTROS VALES'], [304, vale], [459, vale]],
  [[14, '998'], [37, 'I.N.S.S.'], [314, '8,12'], [459, '225,75'], [538, 'Assinatura do Funcionário']],
  [[20, '56'], [37, 'VALE TRANSPORTE DESCONTO'], [304, '154,00'], [459, '150,17']],
  [[14, '657'], [37, 'DESC. EMP. CRED. TRAB'], [459, '100,00']],
  [[358, 'Total de Vencimentos'], [437, 'Total de Descontos']],
  [[371, '2.800,00'], [449, '1.075,92']],
  [[343, 'Valor Líquido'], [449, '1.724,08']],
  [[33, 'Salário Base'], [117, 'Sal. Contr. INSS'], [202, 'Base Cálc. FGTS'], [291, 'F.G.T.S do Mês']],
  [[25, '2.800,00'], [112, '2.800,00'], [199, '2.800,00'], [291, '224,00']],
];

describe('leitura do recibo de pagamento', () => {
  it('lê funcionário, valores e ignora a segunda via', () => {
    const p = agruparLinhas(pagina([...via('10', 'JOÃO DA SILVA', '600,00'), ...via('10', 'JOÃO DA SILVA', '600,00')]));
    const r = lerRecibos([p]);
    expect(r.competencia).toBe('2026-10');
    expect(r.cnpj).toBe('11.222.333/0001-81');
    expect(r.funcionarios).toHaveLength(1);
    const f = r.funcionarios[0];
    expect(f).toMatchObject({
      codigo: '10', nome: 'JOÃO DA SILVA', funcao: 'SERRALHEIRO', admissao: '2026-08-01', bruto_centavos: 280000, liquido_centavos: 172408,
      salario_base_centavos: 280000, fgts_centavos: 22400, inss_centavos: 22575, vales_centavos: 60000, consignado_centavos: 10000,
    });
    expect(r.avisos).toEqual([]);
  });

  it('avisa quando os totais não fecham', () => {
    const linhas = via('3', 'MARIA', '0,00').map((l) => l.map(([x, s]) => [x, s === '1.724,08' ? '1.700,00' : s] as [number, string]));
    const r = lerRecibos([agruparLinhas(pagina(linhas))]);
    expect(r.avisos.some((a) => a.includes('não fecham'))).toBe(true);
  });

  it('normaliza nomes para comparar', () => {
    expect(normalizarNome('  José  Gonçalves ')).toBe('JOSE GONCALVES');
  });
});
