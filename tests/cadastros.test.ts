import { describe, expect, it } from 'vitest';
import { avaliar, validarFormula } from '../src/worker/lib/formula';
import { cnpjValido, cpfValido, normalizarDocumento } from '../src/worker/lib/documentos';
import { calcularItem } from '../src/worker/lib/calculo';
import { esquemaCliente, esquemaMaterial } from '../src/worker/esquemas';

describe('fórmulas das tipologias', () => {
  const v = { L: 1500, A: 1200, F: 2 };
  it('calcula expressões com L, A e F', () => {
    expect(avaliar('L', v)).toBe(1500);
    expect(avaliar('(L - 2*45) / F + 12', v)).toBe(717);
    expect(avaliar('teto(A / 500)', v)).toBe(3);
    expect(avaliar('max(L, A) - min(L, A)', v)).toBe(300);
    expect(avaliar('arred(L / 7, 1)', v)).toBe(214.3);
    expect(avaliar('-A + 2', v)).toBe(-1198);
    expect(avaliar('l + a', v)).toBe(2700); // minúsculas também valem
  });
  it('recusa qualquer coisa que não seja matemática', () => {
    expect(validarFormula('L + ')).not.toBeNull();
    expect(validarFormula('process.exit()')).not.toBeNull();
    expect(validarFormula('L; A')).not.toBeNull();
    expect(validarFormula('B * 2')).toMatch(/desconhecida/);
    expect(validarFormula('1,5 * L')).not.toBeNull();
    expect(validarFormula('L / 0')).toMatch(/zero/);
    expect(validarFormula('(L - 90) / F')).toBeNull();
  });
});

describe('documentos', () => {
  it('valida CPF', () => {
    expect(cpfValido('52998224725')).toBe(true);
    expect(cpfValido('52998224724')).toBe(false);
    expect(cpfValido('11111111111')).toBe(false);
  });
  it('valida CNPJ numérico e alfanumérico', () => {
    expect(cnpjValido('11222333000181')).toBe(true);
    expect(cnpjValido('11222333000182')).toBe(false);
    expect(cnpjValido(normalizarDocumento('12.ABC.345/01DE-35'))).toBe(true);
    expect(cnpjValido('12ABC34501DE36')).toBe(false);
  });
  it('cliente com CPF inválido é recusado', () => {
    const r = esquemaCliente.safeParse({ tipo_pessoa: 'F', nome: 'João', documento: '123.456.789-00' });
    expect(r.success).toBe(false);
    const ok = esquemaCliente.safeParse({ tipo_pessoa: 'J', nome: 'Obra X', documento: '11.222.333/0001-81', email: '' });
    expect(ok.success && ok.data.documento).toBe('11222333000181');
  });
});

describe('materiais', () => {
  it('perfil vendido por kg exige peso por metro', () => {
    const r = esquemaMaterial.safeParse({
      codigo: 'SU-001', descricao: 'Marco', categoria: 'perfil', material_base: 'aluminio', unidade_compra: 'kg', custo_centavos: 4500,
    });
    expect(r.success).toBe(false);
  });
});

describe('cálculo de consumo', () => {
  const base = {
    id: 1, posicao: null, material_id: 1, material_codigo: 'X', material_descricao: 'X',
    custo_centavos: 0, peso_kg_m: null, comprimento_barra_mm: null,
    comprimento_formula: null, largura_formula: null, perda_percentual: 0,
  };
  const vars = { L: 1500, A: 1200, F: 2 };

  it('perfil de alumínio por kg: metros × peso', () => {
    const r = calcularItem({ ...base, unidade_compra: 'kg', custo_centavos: 5000, peso_kg_m: 0.5, qtd_formula: '2', comprimento_formula: 'L' }, vars);
    expect(r.consumo).toBe(1.5); // 2 × 1,5 m × 0,5 kg/m
    expect(r.custo_centavos).toBe(7500);
  });
  it('perfil de PVC por barra de 6 m, com perda', () => {
    const r = calcularItem({ ...base, unidade_compra: 'barra', custo_centavos: 12000, comprimento_barra_mm: 6000, qtd_formula: '2', comprimento_formula: 'A', perda_percentual: 10 }, vars);
    expect(r.consumo).toBe(0.44); // 2,4 m ÷ 6 m × 1,1
  });
  it('vidro por m²', () => {
    const r = calcularItem({ ...base, unidade_compra: 'm2', custo_centavos: 15000, qtd_formula: 'F', largura_formula: '(L-100)/F', comprimento_formula: 'A-80' }, vars);
    expect(r.consumo).toBe(1.568); // 2 × 0,7 × 1,12
    expect(r.custo_centavos).toBe(23520);
  });
  it('ferragem por unidade e erro de fórmula não derruba o cálculo', () => {
    expect(calcularItem({ ...base, unidade_compra: 'un', custo_centavos: 800, qtd_formula: 'F*2' }, vars).custo_centavos).toBe(3200);
    expect(calcularItem({ ...base, unidade_compra: 'un', qtd_formula: 'L/0' }, vars).erro).toMatch(/zero/);
  });
});
