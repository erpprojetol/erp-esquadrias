import { somarDias } from './datas';

export interface Condicao {
  id: number;
  nome: string;
  modo: 'parcelado' | 'etapas';
  entrada: number;
  entrada_percentual: number | null;
  parcelas: number;
  intervalo_dias: number;
  primeira_dias: number;
  pct_aprovacao: number;
  pct_entrega: number;
  pct_instalacao: number;
}

export interface Prazo {
  id: number;
  nome: string;
  dias: number;
  tipo_dias: 'uteis' | 'corridos';
  a_partir: 'aprovacao' | 'medicao';
}

export interface ParcelaGerada {
  descricao: string;
  valor_centavos: number;
  gatilho: 'aprovacao' | 'data' | 'entrega' | 'instalacao';
  vencimento: string | null;
}

/** Divide o total pelos percentuais; a diferença de arredondamento vai para a última parcela. */
function dividir(total: number, percentuais: number[]): number[] {
  const vals = percentuais.map((p) => Math.round((total * p) / 100));
  vals[vals.length - 1] += total - vals.reduce((s, v) => s + v, 0);
  return vals;
}

/** Gera as parcelas de um total conforme a condição, a partir da data de aprovação. */
export function gerarParcelas(c: Condicao, total: number, dataAprovacao: string): ParcelaGerada[] {
  if (c.modo === 'etapas') {
    const etapas = [
      { descricao: 'Sinal na aprovação', pct: c.pct_aprovacao, gatilho: 'aprovacao' as const },
      { descricao: 'Na entrega', pct: c.pct_entrega, gatilho: 'entrega' as const },
      { descricao: 'Após a instalação', pct: c.pct_instalacao, gatilho: 'instalacao' as const },
    ].filter((e) => e.pct > 0);
    const vals = dividir(total, etapas.map((e) => e.pct));
    return etapas.map((e, i) => ({
      descricao: e.descricao,
      valor_centavos: vals[i],
      gatilho: e.gatilho,
      vencimento: e.gatilho === 'aprovacao' ? dataAprovacao : null,
    }));
  }

  const n = c.parcelas;
  const temEntrada = !!c.entrada;
  const partes = n + (temEntrada ? 1 : 0);
  if (partes === 0) return [];
  let percentuais: number[];
  if (temEntrada && c.entrada_percentual && n > 0) {
    const resto = (100 - c.entrada_percentual) / n;
    percentuais = [c.entrada_percentual, ...Array(n).fill(resto)];
  } else percentuais = Array(partes).fill(100 / partes);
  const vals = dividir(total, percentuais);

  const out: ParcelaGerada[] = [];
  if (temEntrada) out.push({ descricao: n === 0 ? 'À vista' : 'Entrada', valor_centavos: vals[0], gatilho: 'aprovacao', vencimento: dataAprovacao });
  for (let i = 0; i < n; i++) {
    const venc = somarDias(dataAprovacao, c.primeira_dias + i * c.intervalo_dias);
    out.push({
      descricao: n === 1 ? 'Parcela única' : `Parcela ${i + 1}/${n}`,
      valor_centavos: vals[(temEntrada ? 1 : 0) + i],
      gatilho: venc === dataAprovacao ? 'aprovacao' : 'data',
      vencimento: venc,
    });
  }
  return out;
}

/** Texto legível da condição (aparece na proposta). */
export function descreverCondicao(c: Condicao): string {
  if (c.modo === 'etapas') {
    return [
      c.pct_aprovacao && `${c.pct_aprovacao}% na aprovação`,
      c.pct_entrega && `${c.pct_entrega}% na entrega`,
      c.pct_instalacao && `${c.pct_instalacao}% após a instalação`,
    ]
      .filter(Boolean)
      .join(', ');
  }
  if (c.parcelas === 0) return 'À vista, na aprovação';
  const prazos = Array.from({ length: Math.min(c.parcelas, 12) }, (_, i) => c.primeira_dias + i * c.intervalo_dias).join('/');
  const sufixo = c.parcelas > 12 ? '…' : '';
  const parc = `${c.parcelas}x ${c.parcelas > 1 ? `(${prazos}${sufixo} dias)` : `em ${c.primeira_dias} dias`}`;
  if (!c.entrada) return parc;
  return `Entrada${c.entrada_percentual ? ` de ${c.entrada_percentual}%` : ''} na aprovação + ${parc}`;
}

const ehFimDeSemana = (iso: string) => {
  const d = new Date(iso + 'T12:00:00Z').getUTCDay();
  return d === 0 || d === 6;
};

/** Previsão de entrega a partir da aprovação (feriados não são considerados). */
export function preverEntrega(p: Prazo, dataAprovacao: string): string {
  if (p.tipo_dias === 'corridos') return somarDias(dataAprovacao, p.dias);
  let d = dataAprovacao;
  let n = 0;
  while (n < p.dias) {
    d = somarDias(d, 1);
    if (!ehFimDeSemana(d)) n++;
  }
  return d;
}
