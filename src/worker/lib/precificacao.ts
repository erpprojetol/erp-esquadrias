import { calcularTipologia, type ItemParaCalculo, type ResultadoCalculo } from './calculo';
import { SQL_ITENS } from '../rotas/cadastros';
import { ErroNegocio } from './crud';

export interface Tipologia {
  id: number;
  codigo: string;
  nome: string;
  folhas: number;
  mao_obra_centavos: number;
  largura_min_mm: number | null;
  largura_max_mm: number | null;
  altura_min_mm: number | null;
  altura_max_mm: number | null;
}

/**
 * Custo unitário de uma tipologia numa medida, com o acréscimo da cor
 * aplicado sobre os perfis (pintura, anodização, laminação...).
 */
export async function custoTipologia(
  db: D1Database,
  tipologiaId: number,
  largura: number,
  altura: number,
  corId: number | null,
): Promise<{ tipologia: Tipologia; calculo: ResultadoCalculo & { acrescimo_cor_centavos: number; cor_nome: string | null } }> {
  const tipologia = await db.prepare('SELECT * FROM tipologias WHERE id = ?').bind(tipologiaId).first<Tipologia>();
  if (!tipologia) throw new ErroNegocio(400, 'Tipologia não encontrada.');
  const { results } = await db.prepare(SQL_ITENS).bind(tipologiaId).all<ItemParaCalculo>();
  if (!results.length) throw new ErroNegocio(400, `A tipologia ${tipologia.codigo} ainda não tem composição.`);

  const calc = calcularTipologia(tipologia, results, largura, altura);
  let acrescimo = 0;
  let corNome: string | null = null;
  if (corId) {
    const cor = await db.prepare('SELECT nome, acrescimo_percentual FROM cores WHERE id = ?').bind(corId).first<{ nome: string; acrescimo_percentual: number }>();
    if (!cor) throw new ErroNegocio(400, 'Cor não encontrada.');
    corNome = cor.nome;
    const perfis = calc.itens.filter((i) => i.material_categoria === 'perfil').reduce((s, i) => s + i.custo_centavos, 0);
    acrescimo = Math.round((perfis * cor.acrescimo_percentual) / 100);
  }
  return {
    tipologia,
    calculo: {
      ...calc,
      acrescimo_cor_centavos: acrescimo,
      cor_nome: corNome,
      total_centavos: calc.total_centavos + acrescimo,
    },
  };
}

export const precoComMarkup = (custo: number, markup: number) => Math.round(custo * (1 + markup / 100));

export interface Totais {
  custo_centavos: number;
  subtotal_centavos: number;
  desconto_centavos: number;
  frete_centavos: number;
  instalacao_centavos: number;
  total_centavos: number;
  /** Margem bruta sobre o total (sem impostos e despesas fixas). */
  margem_centavos: number;
  margem_percentual: number;
  area_m2: number;
}

export function calcularTotais(
  orc: { desconto_percentual: number; frete_centavos: number; instalacao_centavos: number },
  itens: { quantidade: number; custo_unit_centavos: number; preco_unit_centavos: number; largura_mm: number | null; altura_mm: number | null }[],
): Totais {
  const custo = itens.reduce((s, i) => s + i.custo_unit_centavos * i.quantidade, 0);
  const subtotal = itens.reduce((s, i) => s + i.preco_unit_centavos * i.quantidade, 0);
  const desconto = Math.round((subtotal * orc.desconto_percentual) / 100);
  const total = subtotal - desconto + orc.frete_centavos + orc.instalacao_centavos;
  const margem = total - custo;
  const area = itens.reduce((s, i) => s + ((i.largura_mm ?? 0) * (i.altura_mm ?? 0) * i.quantidade) / 1_000_000, 0);
  return {
    custo_centavos: custo,
    subtotal_centavos: subtotal,
    desconto_centavos: desconto,
    frete_centavos: orc.frete_centavos,
    instalacao_centavos: orc.instalacao_centavos,
    total_centavos: total,
    margem_centavos: margem,
    margem_percentual: total > 0 ? Math.round((margem / total) * 1000) / 10 : 0,
    area_m2: Math.round(area * 100) / 100,
  };
}
