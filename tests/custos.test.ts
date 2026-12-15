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
