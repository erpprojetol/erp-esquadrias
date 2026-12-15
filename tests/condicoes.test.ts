import { describe, expect, it } from 'vitest';
import { descreverCondicao, gerarParcelas, preverEntrega, type Condicao } from '../src/worker/lib/condicoes';
import { somarMeses } from '../src/worker/lib/datas';

const base: Condicao = {
  id: 1, nome: '', modo: 'parcelado', entrada: 0, entrada_percentual: null, parcelas: 1,
  intervalo_dias: 30, primeira_dias: 30, pct_aprovacao: 0, pct_entrega: 0, pct_instalacao: 0,
};

describe('condições de pagamento', () => {
  it('3x divide igual e soma o total (centavo vai na última)', () => {
    const p = gerarParcelas({ ...base, parcelas: 3 }, 100000, '2026-12-15');
    expect(p.map((x) => x.valor_centavos)).toEqual([33333, 33333, 33334]);
    expect(p.map((x) => x.vencimento)).toEqual(['2027-01-14', '2027-02-13', '2027-03-15']);
    expect(p.every((x) => x.gatilho === 'data')).toBe(true);
  });
  it('Entrada + 2x: três partes iguais, entrada na aprovação', () => {
    const p = gerarParcelas({ ...base, entrada: 1, parcelas: 2 }, 90000, '2026-12-15');
    expect(p.map((x) => [x.descricao, x.valor_centavos, x.vencimento])).toEqual([
      ['Entrada', 30000, '2026-12-15'],
      ['Parcela 1/2', 30000, '2027-01-14'],
      ['Parcela 2/2', 30000, '2027-02-13'],
    ]);
  });
  it('Entrada de 50% + 2x', () => {
    const p = gerarParcelas({ ...base, entrada: 1, entrada_percentual: 50, parcelas: 2 }, 100000, '2026-12-15');
    expect(p.map((x) => x.valor_centavos)).toEqual([50000, 25000, 25000]);
  });
  it('à vista na aprovação', () => {
    const p = gerarParcelas({ ...base, entrada: 1, parcelas: 0 }, 5000, '2026-12-15');
    expect(p).toEqual([{ descricao: 'À vista', valor_centavos: 5000, gatilho: 'aprovacao', vencimento: '2026-12-15' }]);
  });
  it('por etapas da obra', () => {
    const c = { ...base, modo: 'etapas' as const, pct_aprovacao: 50, pct_entrega: 30, pct_instalacao: 20 };
    const p = gerarParcelas(c, 281071, '2026-12-15');
    expect(p.map((x) => [x.gatilho, x.valor_centavos, x.vencimento])).toEqual([
      ['aprovacao', 140536, '2026-12-15'],
      ['entrega', 84321, null],
      ['instalacao', 56214, null],
    ]);
    expect(descreverCondicao(c)).toBe('50% na aprovação, 30% na entrega, 20% após a instalação');
  });
  it('descrições', () => {
    expect(descreverCondicao({ ...base, parcelas: 3 })).toBe('3x (30/60/90 dias)');
    expect(descreverCondicao({ ...base, entrada: 1, parcelas: 2 })).toBe('Entrada na aprovação + 2x (30/60 dias)');
  });
});

describe('prazos', () => {
  it('dias úteis pulam fim de semana', () => {
    // 15/12/2026 é terça: +5 úteis = terça 22/12
    expect(preverEntrega({ id: 1, nome: '', dias: 5, tipo_dias: 'uteis', a_partir: 'aprovacao' }, '2026-12-15')).toBe('2026-12-22');
    expect(preverEntrega({ id: 1, nome: '', dias: 30, tipo_dias: 'corridos', a_partir: 'aprovacao' }, '2026-12-15')).toBe('2027-01-14');
  });
  it('somar meses respeita fim de mês', () => {
    expect(somarMeses('2027-01-31', 1)).toBe('2027-02-28');
    expect(somarMeses('2026-12-15', 2)).toBe('2027-02-15');
  });
});
