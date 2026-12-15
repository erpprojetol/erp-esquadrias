/**
 * Avaliador seguro de fórmulas das tipologias (nunca usa eval).
 * Aceita: números (ponto decimal), variáveis L, A, F, + - * / ( ), e as funções
 * min, max, arred, teto, piso, abs. Ex.: "(L - 2*45) / F + 12", "teto(A / 600)".
 */

export type Variaveis = Record<string, number>;

const FUNCOES: Record<string, (...a: number[]) => number> = {
  min: (...a) => Math.min(...a),
  max: (...a) => Math.max(...a),
  arred: (x, casas = 0) => {
    const f = 10 ** casas;
    return Math.round(x * f) / f;
  },
  teto: (x) => Math.ceil(x),
  piso: (x) => Math.floor(x),
  abs: (x) => Math.abs(x),
};

export const VARIAVEIS_PERMITIDAS = ['L', 'A', 'F'] as const;

type Token = { t: 'num'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string };

export class ErroFormula extends Error {}

function tokenizar(s: string): Token[] {
  if (s.length > 300) throw new ErroFormula('Fórmula longa demais.');
  const out: Token[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === ' ' || c === '\t') { i++; continue; }
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < s.length && /[0-9.]/.test(s[j])) j++;
      const txt = s.slice(i, j);
      if (!/^\d+(\.\d+)?$|^\.\d+$/.test(txt)) throw new ErroFormula(`Número inválido: "${txt}". Use ponto para decimais.`);
      out.push({ t: 'num', v: Number(txt) });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < s.length && /[A-Za-z_0-9]/.test(s[j])) j++;
      out.push({ t: 'id', v: s.slice(i, j) });
      i = j;
      continue;
    }
    if ('+-*/(),'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    throw new ErroFormula(`Caractere não permitido: "${c}".`);
  }
  return out;
}

export function avaliar(formula: string, vars: Variaveis): number {
  const tk = tokenizar(formula.trim());
  if (!tk.length) throw new ErroFormula('Fórmula vazia.');
  let p = 0;
  const ver = () => tk[p];
  const espera = (op: string) => {
    const t = tk[p];
    if (!t || t.t !== 'op' || t.v !== op) throw new ErroFormula(`Esperado "${op}".`);
    p++;
  };

  function expr(): number {
    let v = termo();
    while (ver()?.t === 'op' && (ver()!.v === '+' || ver()!.v === '-')) {
      const op = tk[p++].v;
      const d = termo();
      v = op === '+' ? v + d : v - d;
    }
    return v;
  }
  function termo(): number {
    let v = fator();
    while (ver()?.t === 'op' && (ver()!.v === '*' || ver()!.v === '/')) {
      const op = tk[p++].v;
      const d = fator();
      if (op === '/' && d === 0) throw new ErroFormula('Divisão por zero.');
      v = op === '*' ? v * d : v / d;
    }
    return v;
  }
  function fator(): number {
    const t = tk[p];
    if (!t) throw new ErroFormula('Fórmula incompleta.');
    if (t.t === 'op' && t.v === '-') { p++; return -fator(); }
    if (t.t === 'op' && t.v === '+') { p++; return fator(); }
    if (t.t === 'num') { p++; return t.v; }
    if (t.t === 'op' && t.v === '(') { p++; const v = expr(); espera(')'); return v; }
    if (t.t === 'id') {
      p++;
      const fn = FUNCOES[t.v.toLowerCase()];
      if (fn) {
        espera('(');
        const args = [expr()];
        while (ver()?.t === 'op' && ver()!.v === ',') { p++; args.push(expr()); }
        espera(')');
        return fn(...args);
      }
      const nome = t.v.toUpperCase();
      if (nome in vars) return vars[nome];
      throw new ErroFormula(`Variável desconhecida: "${t.v}". Use L, A ou F.`);
    }
    throw new ErroFormula(`Símbolo inesperado: "${t.v}".`);
  }

  const v = expr();
  if (p < tk.length) throw new ErroFormula(`Símbolo inesperado: "${tk[p].v}".`);
  if (!Number.isFinite(v)) throw new ErroFormula('Resultado inválido.');
  return v;
}

/** Valida a sintaxe testando com medidas de exemplo. Devolve a mensagem de erro ou null. */
export function validarFormula(formula: string): string | null {
  try {
    avaliar(formula, { L: 1500, A: 1200, F: 2 });
    return null;
  } catch (e) {
    return e instanceof ErroFormula ? e.message : 'Fórmula inválida.';
  }
}
