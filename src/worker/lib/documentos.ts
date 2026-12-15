/** Validação de CPF e CNPJ (inclusive o CNPJ alfanumérico). */

export function normalizarDocumento(doc: string): string {
  return doc.toUpperCase().replace(/[.\-\/\s]/g, '');
}

export function cpfValido(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const d = cpf.split('').map(Number);
  for (const n of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += d[i] * (n + 1 - i);
    const dv = ((soma * 10) % 11) % 10;
    if (dv !== d[n]) return false;
  }
  return true;
}

/** CNPJ numérico ou alfanumérico: 12 caracteres [0-9A-Z] + 2 dígitos verificadores. */
export function cnpjValido(cnpj: string): boolean {
  if (!/^[0-9A-Z]{12}\d{2}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;
  const v = cnpj.split('').map((c) => c.charCodeAt(0) - 48);
  const calc = (n: number) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = pesos.reduce((s, p, i) => s + p * v[i], 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === v[12] && calc(13) === v[13];
}

export function documentoValido(tipo: 'F' | 'J', doc: string): boolean {
  return tipo === 'F' ? cpfValido(doc) : cnpjValido(doc);
}
