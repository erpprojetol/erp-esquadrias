/**
 * Leitor de extrato OFX (formato SGML do OFX 1.x, usado pela maioria dos bancos brasileiros, e XML do 2.x).
 * Não depende de bibliotecas: procura cada <STMTTRN> e lê as tags que importam.
 */

export interface TransacaoOFX {
  fitid: string;
  data: string; // AAAA-MM-DD
  valor_centavos: number; // positivo = entrada, negativo = saída
  descricao: string;
  documento: string | null;
}

export interface ExtratoOFX {
  banco: string | null;
  agencia: string | null;
  conta: string | null;
  inicio: string | null;
  fim: string | null;
  transacoes: TransacaoOFX[];
}

function tag(bloco: string, nome: string): string | null {
  const m = bloco.match(new RegExp(`<${nome}>\\s*([^<\\r\\n]*)`, 'i'));
  const v = m?.[1].trim();
  return v ? decodificar(v) : null;
}

function decodificar(v: string) {
  return v.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/\s+/g, ' ');
}

function data(v: string | null): string | null {
  const m = v?.match(/^(\d{4})(\d{2})(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** "1.234,56", "-1234.56", "1234,5" → centavos */
export function valorOFX(v: string): number {
  let s = v.replace(/\s/g, '');
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (s.includes(',')) s = s.replace(',', '.');
  const n = Number(s);
  if (!Number.isFinite(n)) throw new Error(`Valor inválido no extrato: ${v}`);
  return Math.round(n * 100);
}

export function lerOFX(texto: string): ExtratoOFX {
  if (!/<OFX>/i.test(texto)) throw new Error('O arquivo não parece ser um extrato OFX.');
  const corpo = texto.slice(texto.search(/<OFX>/i));
  // Cada transação vai de <STMTTRN> até </STMTTRN> ou, no SGML sem fechamento, até a próxima.
  const partes = corpo.split(/<STMTTRN>/i).slice(1).map((p) => p.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0]);
  const vistos = new Map<string, number>();
  const transacoes: TransacaoOFX[] = [];
  for (const p of partes) {
    const dt = data(tag(p, 'DTPOSTED'));
    const amt = tag(p, 'TRNAMT');
    if (!dt || !amt) continue;
    const valor = valorOFX(amt);
    if (valor === 0) continue;
    const descricao = [tag(p, 'NAME'), tag(p, 'MEMO')].filter((x, i, a) => x && a.indexOf(x) === i).join(' · ') || tag(p, 'TRNTYPE') || 'Movimento';
    let fitid = tag(p, 'FITID');
    if (!fitid) {
      // Sem FITID: identidade pela data, valor e descrição (repetidos no mesmo dia ganham um contador).
      const base = `${dt}|${valor}|${descricao}`;
      const n = (vistos.get(base) ?? 0) + 1;
      vistos.set(base, n);
      fitid = `sem-id:${base}|${n}`;
    }
    transacoes.push({ fitid: fitid.slice(0, 200), data: dt, valor_centavos: valor, descricao: descricao.slice(0, 300), documento: tag(p, 'CHECKNUM') ?? tag(p, 'REFNUM') });
  }
  return {
    banco: tag(corpo, 'BANKID'),
    agencia: tag(corpo, 'BRANCHID'),
    conta: tag(corpo, 'ACCTID'),
    inicio: data(tag(corpo, 'DTSTART')),
    fim: data(tag(corpo, 'DTEND')),
    transacoes,
  };
}
