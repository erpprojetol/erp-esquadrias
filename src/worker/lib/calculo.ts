import { avaliar, ErroFormula } from './formula';

export interface ItemParaCalculo {
  id: number;
  posicao: string | null;
  material_id: number;
  material_codigo: string;
  material_descricao: string;
  material_categoria?: string;
  unidade_compra: string;
  custo_centavos: number;
  peso_kg_m: number | null;
  comprimento_barra_mm: number | null;
  qtd_formula: string;
  comprimento_formula: string | null;
  largura_formula: string | null;
  perda_percentual: number;
}

export interface ItemCalculado {
  id: number;
  material_categoria?: string;
  posicao: string | null;
  material_id: number;
  material_codigo: string;
  material_descricao: string;
  quantidade: number;
  comprimento_mm: number | null;
  largura_mm: number | null;
  consumo: number;
  unidade: string;
  custo_centavos: number;
  erro?: string;
}

export interface ResultadoCalculo {
  itens: ItemCalculado[];
  material_centavos: number;
  mao_obra_centavos: number;
  total_centavos: number;
  avisos: string[];
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Calcula o consumo de cada item na UNIDADE DE COMPRA do material:
 * - m: metros lineares (qtd × comprimento)
 * - kg: metros × peso por metro (perfis de alumínio)
 * - barra: metros ÷ comprimento da barra (estimativa; o plano de corte vem depois)
 * - m2: qtd × largura × altura (vidros)
 * - demais (un, par, kit...): quantidade de peças
 * A perda (%) é aplicada sobre o consumo.
 */
export function calcularItem(item: ItemParaCalculo, vars: { L: number; A: number; F: number }): ItemCalculado {
  const base = {
    id: item.id,
    posicao: item.posicao,
    material_id: item.material_id,
    material_codigo: item.material_codigo,
    material_descricao: item.material_descricao,
    material_categoria: item.material_categoria,
    unidade: item.unidade_compra,
  };
  try {
    const qtd = avaliar(item.qtd_formula, vars);
    const comp = item.comprimento_formula ? avaliar(item.comprimento_formula, vars) : null;
    const larg = item.largura_formula ? avaliar(item.largura_formula, vars) : null;
    if (qtd < 0 || (comp != null && comp < 0) || (larg != null && larg < 0)) throw new ErroFormula('Resultado negativo.');

    const metros = comp != null ? (qtd * comp) / 1000 : null;
    let consumo: number;
    switch (item.unidade_compra) {
      case 'm':
        consumo = metros ?? qtd;
        break;
      case 'kg':
        consumo = metros != null && item.peso_kg_m ? metros * item.peso_kg_m : qtd;
        break;
      case 'barra':
        consumo = metros != null && item.comprimento_barra_mm ? (metros * 1000) / item.comprimento_barra_mm : qtd;
        break;
      case 'm2':
        consumo = comp != null && larg != null ? (qtd * comp * larg) / 1_000_000 : qtd;
        break;
      default:
        consumo = qtd;
    }
    consumo *= 1 + item.perda_percentual / 100;
    return {
      ...base,
      quantidade: r3(qtd),
      comprimento_mm: comp == null ? null : Math.round(comp * 10) / 10,
      largura_mm: larg == null ? null : Math.round(larg * 10) / 10,
      consumo: r3(consumo),
      custo_centavos: Math.round(consumo * item.custo_centavos),
    };
  } catch (e) {
    return {
      ...base,
      quantidade: 0,
      comprimento_mm: null,
      largura_mm: null,
      consumo: 0,
      custo_centavos: 0,
      erro: e instanceof ErroFormula ? e.message : 'Erro no cálculo.',
    };
  }
}

export function calcularTipologia(
  tip: { folhas: number; mao_obra_centavos: number; largura_min_mm: number | null; largura_max_mm: number | null; altura_min_mm: number | null; altura_max_mm: number | null },
  itens: ItemParaCalculo[],
  largura: number,
  altura: number,
): ResultadoCalculo {
  const vars = { L: largura, A: altura, F: tip.folhas };
  const calculados = itens.map((i) => calcularItem(i, vars));
  const avisos: string[] = [];
  if (tip.largura_min_mm && largura < tip.largura_min_mm) avisos.push(`Largura abaixo do mínimo da tipologia (${tip.largura_min_mm} mm).`);
  if (tip.largura_max_mm && largura > tip.largura_max_mm) avisos.push(`Largura acima do máximo da tipologia (${tip.largura_max_mm} mm).`);
  if (tip.altura_min_mm && altura < tip.altura_min_mm) avisos.push(`Altura abaixo do mínimo da tipologia (${tip.altura_min_mm} mm).`);
  if (tip.altura_max_mm && altura > tip.altura_max_mm) avisos.push(`Altura acima do máximo da tipologia (${tip.altura_max_mm} mm).`);
  for (const c of calculados) if (c.erro) avisos.push(`${c.material_codigo}: ${c.erro}`);
  const material = calculados.reduce((s, c) => s + c.custo_centavos, 0);
  return {
    itens: calculados,
    material_centavos: material,
    mao_obra_centavos: tip.mao_obra_centavos,
    total_centavos: material + tip.mao_obra_centavos,
    avisos,
  };
}
