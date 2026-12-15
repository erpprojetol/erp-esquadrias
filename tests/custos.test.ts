import { describe, expect, it } from 'vitest';
import { custoOrcadoPorLinha } from '../src/worker/rotas/custos';

describe('custo orçado por linha', () => {
  it('quebra a composição pelas linhas e soma o custo total', () => {
    const calc = {
      itens: [
        { material_categoria: 'perfil', custo_centavos: 4775 },
        { material_categoria: 'vidro', custo_centavos: 14896 },
        { material_categoria: 'ferragem', custo_centavos: 3400 },
      ],
      acrescimo_cor_centavos: 955,
      mao_obra_centavos: 8000,
      total_centavos: 32026,
    };
    const r = custoOrcadoPorLinha([
      { quantidade: 2, tipologia_id: 1, custo_unit_centavos: 32026, calculo_json: JSON.stringify(calc) },
      { quantidade: 1, tipologia_id: null, custo_unit_centavos: 95000, calculo_json: null },
    ]);
    expect(r.perfis).toBe((4775 + 955) * 2);
    expect(r.vidros).toBe(14896 * 2);
    expect(r.ferragens).toBe(3400 * 2);
    expect(r.mao_obra).toBe(16000);
    expect(r.avulsos).toBe(95000);
    expect(r.outros).toBe(0);
    expect(Object.values(r).reduce((a, b) => a + b, 0)).toBe(32026 * 2 + 95000);
  });
});

import { precoPorUnidade } from '../src/worker/rotas/apontamentos';

describe('apontamento: preço por unidade de consumo', () => {
  const perfilKg = { id: 1, codigo: 'SU', descricao: 'x', categoria: 'perfil', unidade_compra: 'kg', custo_centavos: 4890, peso_kg_m: 0.62, comprimento_barra_mm: 6000 };
  it('metro de perfil comprado por kg', () => {
    expect(Math.round(precoPorUnidade(perfilKg, 'm')!)).toBe(3032); // 48,90 × 0,62
    expect(Math.round(precoPorUnidade(perfilKg, 'barra')!)).toBe(18191); // 6 m
    expect(precoPorUnidade(perfilKg, 'kg')).toBe(4890);
  });
  it('metro de PVC comprado por barra', () => {
    const pvc = { ...perfilKg, unidade_compra: 'barra', custo_centavos: 12000, peso_kg_m: null };
    expect(precoPorUnidade(pvc, 'm')).toBe(2000);
    expect(precoPorUnidade(pvc, 'kg')).toBeNull();
  });
});
