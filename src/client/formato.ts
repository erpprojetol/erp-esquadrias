const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });

export const dinheiro = (centavos: number | null | undefined) => moeda.format((centavos ?? 0) / 100);
export const numero = (n: number | null | undefined) => (n == null ? '' : decimal.format(n));

/** "1.234,56" → 123456 (centavos). Devolve null se vazio, NaN se inválido. */
export function lerDinheiro(txt: string): number | null {
  const limpo = txt.replace(/[R$\s.]/g, '').replace(',', '.');
  if (!limpo) return null;
  if (!/^\d+(\.\d{0,2})?$/.test(limpo)) return NaN;
  return Math.round(Number(limpo) * 100);
}

export const centavosParaTexto = (c: number | null | undefined) =>
  c == null ? '' : (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Aceita vírgula ou ponto como decimal. */
export function lerNumero(txt: string): number | null {
  const limpo = txt.trim().replace(/\./g, (m, i, s) => (s.includes(',') ? '' : m)).replace(',', '.');
  if (!limpo) return null;
  const n = Number(limpo);
  return Number.isFinite(n) ? n : NaN;
}

export const numeroParaTexto = (n: number | null | undefined) => (n == null ? '' : String(n).replace('.', ','));

export function formatarDocumento(doc: string | null | undefined): string {
  if (!doc) return '';
  if (doc.length === 11) return doc.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  if (doc.length === 14) return doc.replace(/^(.{2})(.{3})(.{3})(.{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  return doc;
}

export function formatarCep(cep: string | null | undefined) {
  return cep && cep.length === 8 ? `${cep.slice(0, 5)}-${cep.slice(5)}` : cep ?? '';
}

export const ROTULOS = {
  material_base: { aluminio: 'Alumínio', pvc: 'PVC', aco: 'Aço', madeira: 'Madeira', vidro: 'Vidro', outro: 'Outro' },
  categoria: {
    perfil: 'Perfil',
    vidro: 'Vidro',
    ferragem: 'Ferragem',
    acessorio: 'Acessório',
    componente: 'Componente',
    insumo: 'Insumo',
    servico: 'Serviço',
  },
  unidade: { kg: 'kg', barra: 'barra', m: 'm', m2: 'm²', un: 'un', par: 'par', cx: 'cx', kit: 'kit' },
  abertura: {
    correr: 'De correr',
    maxim_ar: 'Maxim-ar',
    giro: 'De giro',
    pivotante: 'Pivotante',
    basculante: 'Basculante',
    fixo: 'Fixo',
    camarao: 'Camarão',
    guilhotina: 'Guilhotina',
    outro: 'Outro',
  },
  tipo_cor: { natural: 'Natural', anodizado: 'Anodizado', pintura: 'Pintura eletrostática', pvc: 'PVC', laminado: 'Laminado/madeirado', outro: 'Outro' },
} as const;

export const opcoes = (mapa: Record<string, string>) => Object.entries(mapa).map(([valor, rotulo]) => ({ valor, rotulo }));
