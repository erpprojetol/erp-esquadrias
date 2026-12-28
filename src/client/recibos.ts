/// <reference types="vite/client" />
/**
 * Leitura do PDF de "Recibo de Pagamento" (folha mensal) que a contabilidade manda.
 * O PDF é lido no navegador (não sai do computador): pega o texto com a posição de cada pedaço,
 * monta as linhas e procura os blocos de cada funcionário. Cada recibo costuma vir em duas vias; repetidos são ignorados.
 */

export interface Texto {
  s: string;
  x: number;
  y: number;
}

export interface Evento {
  codigo: string;
  descricao: string;
  referencia: string | null;
  vencimento_centavos: number;
  desconto_centavos: number;
}

export interface ReciboFuncionario {
  codigo: string | null;
  nome: string;
  funcao: string | null;
  admissao: string | null;
  eventos: Evento[];
  bruto_centavos: number;
  descontos_centavos: number;
  liquido_centavos: number;
  salario_base_centavos: number;
  fgts_centavos: number;
  inss_centavos: number;
  vales_centavos: number;
  /** Desconto de empréstimo consignado (Crédito do Trabalhador): a empresa repassa na guia do FGTS Digital. */
  consignado_centavos: number;
  /** Recibo de pró-labore (sócio), não de salário. */
  pro_labore: boolean;
}

export interface LeituraRecibos {
  empresa: string | null;
  cnpj: string | null;
  competencia: string | null;
  tipo: string | null;
  funcionarios: ReciboFuncionario[];
  avisos: string[];
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const RE_DINHEIRO = /^-?\d{1,3}(\.\d{3})*,\d{2}$/;
const RE_HORAS = /^\d{1,3}:\d{2}$/;

export const dinheiroDoTexto = (s: string) => {
  const neg = s.startsWith('-');
  const [inteiro, dec] = s.replace('-', '').replace(/\./g, '').split(',');
  const v = Number(inteiro) * 100 + Number(dec);
  return neg ? -v : v;
};

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const normalizarNome = (s: string) => semAcento(s).toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();

/** Junta os pedaços de texto em linhas (mesma altura), da esquerda para a direita. */
export function agruparLinhas(itens: Texto[]): Texto[][] {
  const ordenados = itens.filter((i) => i.s.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
  const linhas: { y: number; itens: Texto[] }[] = [];
  for (const it of ordenados) {
    const l = linhas.find((x) => Math.abs(x.y - it.y) < 2.5);
    if (l) l.itens.push({ ...it, s: it.s.trim() });
    else linhas.push({ y: it.y, itens: [{ ...it, s: it.s.trim() }] });
  }
  return linhas.map((l) => l.itens.sort((a, b) => a.x - b.x));
}

const texto = (l: Texto[]) => l.map((i) => i.s).join(' ');
const valores = (l: Texto[]) => l.filter((i) => RE_DINHEIRO.test(i.s)).map((i) => dinheiroDoTexto(i.s));

function novoFuncionario(): ReciboFuncionario {
  return {
    codigo: null, nome: '', funcao: null, admissao: null, eventos: [], bruto_centavos: 0, descontos_centavos: 0, liquido_centavos: 0,
    salario_base_centavos: 0, fgts_centavos: 0, inss_centavos: 0, vales_centavos: 0, consignado_centavos: 0, pro_labore: false,
  };
}

/** Classifica um evento pelo nome: vales/adiantamentos já pagos e INSS descontado. */
function classificar(f: ReciboFuncionario, e: Evento) {
  const d = normalizarNome(e.descricao);
  if (/PRO ?LABORE/.test(d) && e.vencimento_centavos) f.pro_labore = true;
  // INSS descontado (do empregado ou, no pró-labore, "INSS EMPREGADOR"): vai para a guia de INSS.
  if (/^I ?N ?S ?S\b|\bINSS\b/.test(d) && e.desconto_centavos) f.inss_centavos += e.desconto_centavos;
  else if (e.desconto_centavos && /CRED\b.*TRAB|CONSIGNAD|EMPRESTIMO/.test(d)) f.consignado_centavos += e.desconto_centavos;
  else if (e.desconto_centavos && /ADIANT|VALES?\b/.test(d) && !/TRANSPORTE|ALIMENTA|REFEI/.test(d)) f.vales_centavos += e.desconto_centavos;
}

/** Lê as linhas de todas as páginas (já agrupadas) e devolve os recibos encontrados. */
export function lerRecibos(paginas: Texto[][][]): LeituraRecibos {
  const r: LeituraRecibos = { empresa: null, cnpj: null, competencia: null, tipo: null, funcionarios: [], avisos: [] };
  const vistos = new Set<string>();

  for (const linhas of paginas) {
    let atual: ReciboFuncionario | null = null;
    let colunas: { cbo: number; ref: number; venc: number; desc: number } = { cbo: 350, ref: 282, venc: 358, desc: 439 };
    let esperando: 'nome' | 'funcao' | 'totais' | 'bases' | null = null;
    let emEventos = false;

    const fechar = () => {
      if (!atual || !atual.nome) return;
      const chave = `${atual.codigo ?? ''}|${normalizarNome(atual.nome)}`;
      if (!vistos.has(chave)) {
        vistos.add(chave);
        r.funcionarios.push(atual);
      }
      atual = null;
    };

    linhas.forEach((l, idx) => {
      const t = texto(l);
      if (idx === 0 && !r.empresa && !/CNPJ/i.test(t)) r.empresa = t;
      const cnpj = t.match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/);
      if (cnpj && !r.cnpj) r.cnpj = cnpj[0];
      if (!r.tipo) {
        const tp = t.match(/Folha\s+\S+/i) ?? t.match(/(13º?\s*Sal[áa]rio|F[ée]rias|Adiantamento)/i);
        if (tp) r.tipo = tp[0];
      }
      const m = semAcento(t.toLowerCase()).match(/(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+(\d{4})/);
      if (m && !r.competencia) r.competencia = `${m[2]}-${String(MESES.map((x) => semAcento(x)).indexOf(m[1]) + 1).padStart(2, '0')}`;

      if (/Nome do Funcion/i.test(t)) {
        fechar();
        atual = novoFuncionario();
        const cbo = l.find((i) => /^CBO$/i.test(i.s));
        if (cbo) colunas.cbo = cbo.x;
        esperando = 'nome';
        emEventos = false;
        return;
      }
      if (!atual) return;
      const f: ReciboFuncionario = atual;

      if (esperando === 'nome') {
        const antesCbo = l.filter((i) => i.x < colunas.cbo - 15);
        if (antesCbo[0] && /^\d+$/.test(antesCbo[0].s)) f.codigo = antesCbo.shift()!.s;
        f.nome = antesCbo.filter((i) => !/^\d+$/.test(i.s)).map((i) => i.s).join(' ').replace(/\s+/g, ' ').trim();
        esperando = 'funcao';
        return;
      }
      if (esperando === 'funcao') {
        const dt = t.match(/(\d{2})\/(\d{2})\/(\d{4})/);
        if (dt) f.admissao = `${dt[3]}-${dt[2]}-${dt[1]}`;
        const fn = l.filter((i) => i.x < colunas.cbo - 15 && !/Admiss/i.test(i.s)).map((i) => i.s).join(' ').trim();
        f.funcao = fn || null;
        esperando = null;
        return;
      }
      if (/Descri[çc][ãa]o/i.test(t) && /Vencimentos/i.test(t) && /Descontos/i.test(t)) {
        const achar = (re: RegExp, padrao: number) => l.find((i) => re.test(i.s))?.x ?? padrao;
        colunas = { ...colunas, ref: achar(/Refer/i, colunas.ref), venc: achar(/Vencimentos/i, colunas.venc), desc: achar(/Descontos/i, colunas.desc) };
        emEventos = true;
        return;
      }
      if (/Total de Vencimentos/i.test(t)) {
        emEventos = false;
        esperando = 'totais';
        return;
      }
      if (esperando === 'totais') {
        const v = valores(l);
        if (v.length >= 2) {
          f.bruto_centavos = v[0];
          f.descontos_centavos = v[1];
          esperando = null;
        }
        return;
      }
      if (/Valor L[íi]quido/i.test(t)) {
        emEventos = false;
        const v = valores(l);
        if (v.length) f.liquido_centavos = v[v.length - 1];
        return;
      }
      if (/Sal[áa]rio Base/i.test(t)) {
        emEventos = false;
        esperando = 'bases';
        return;
      }
      if (esperando === 'bases') {
        const v = valores(l);
        if (v.length >= 4) {
          f.salario_base_centavos = v[0];
          f.fgts_centavos = v[3];
          esperando = null;
          fechar();
        }
        return;
      }
      if (emEventos) {
        const util = l.filter((i) => i.x < colunas.desc + 60);
        if (!util.length || !/^\d+$/.test(util[0].s) || util[0].x > colunas.ref - 100) return;
        const ev: Evento = { codigo: util[0].s, descricao: '', referencia: null, vencimento_centavos: 0, desconto_centavos: 0 };
        const desc: string[] = [];
        for (const i of util.slice(1)) {
          const numero = RE_DINHEIRO.test(i.s) || RE_HORAS.test(i.s);
          if (!numero || i.x < colunas.ref - 20) {
            if (!numero) desc.push(i.s);
            continue;
          }
          const dist = [Math.abs(i.x - colunas.ref), Math.abs(i.x - colunas.venc), Math.abs(i.x - colunas.desc)];
          const col = dist.indexOf(Math.min(...dist));
          if (col === 0 || !RE_DINHEIRO.test(i.s)) ev.referencia = i.s;
          else if (col === 1) ev.vencimento_centavos = dinheiroDoTexto(i.s);
          else ev.desconto_centavos = dinheiroDoTexto(i.s);
        }
        ev.descricao = desc.join(' ');
        f.eventos.push(ev);
        classificar(f, ev);
      }
    });
    fechar();
  }

  if (r.tipo && !/mensal/i.test(r.tipo)) r.avisos.push(`Este PDF parece ser de "${r.tipo}", não da folha mensal. Confira antes de lançar.`);
  for (const f of r.funcionarios) {
    if (!f.liquido_centavos && !f.bruto_centavos) r.avisos.push(`Não consegui ler os valores de ${f.nome}.`);
    else if (f.bruto_centavos - f.descontos_centavos !== f.liquido_centavos)
      r.avisos.push(`Os totais de ${f.nome} não fecham (vencimentos − descontos ≠ líquido). Confira o valor.`);
  }
  return r;
}

/** Abre o PDF no navegador e lê os recibos. */
export async function lerPdfRecibos(arquivo: File): Promise<LeituraRecibos & { paginas: number; semTexto: boolean }> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()), disableFontFace: true, useSystemFonts: false });
  const doc = await tarefa.promise;
  const paginas: Texto[][][] = [];
  let pedacos = 0;
  for (let n = 1; n <= doc.numPages; n++) {
    const pg = await doc.getPage(n);
    const tc = await pg.getTextContent();
    const itens: Texto[] = [];
    for (const i of tc.items) if ('str' in i && i.str.trim()) itens.push({ s: i.str, x: i.transform[4], y: i.transform[5] });
    pedacos += itens.length;
    paginas.push(agruparLinhas(itens));
  }
  await tarefa.destroy();
  return { ...lerRecibos(paginas), paginas: doc.numPages, semTexto: pedacos < 10 };
}
