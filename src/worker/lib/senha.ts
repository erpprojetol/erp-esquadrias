/**
 * Hash de senhas com PBKDF2-SHA256 (Web Crypto nativo do Cloudflare).
 * Formato: pbkdf2_sha256$<iteracoes>$<sal base64>$<hash base64>
 * O número de iterações fica gravado em cada hash, então pode ser aumentado
 * depois: no próximo login a senha é regravada com o valor novo.
 */

export const ITERACOES_PADRAO = 60_000;

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))));
const deB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derivar(senha: string, sal: Uint8Array, iteracoes: number): Promise<Uint8Array> {
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteracoes }, chave, 256);
  return new Uint8Array(bits);
}

export async function gerarHash(senha: string, iteracoes = ITERACOES_PADRAO): Promise<string> {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2_sha256$${iteracoes}$${b64(sal)}$${b64(await derivar(senha, sal, iteracoes))}`;
}

/** Comparação em tempo constante. */
function iguais(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

export async function verificarSenha(senha: string, armazenado: string | null): Promise<{ ok: boolean; iteracoes: number }> {
  const partes = (armazenado ?? '').split('$');
  if (partes.length !== 4 || partes[0] !== 'pbkdf2_sha256') {
    // Usuário inexistente ou sem senha: calcula mesmo assim para não revelar isso pelo tempo de resposta.
    await derivar(senha, new Uint8Array(16), ITERACOES_PADRAO);
    return { ok: false, iteracoes: 0 };
  }
  const iteracoes = Number(partes[1]);
  const calculado = await derivar(senha, deB64(partes[2]), iteracoes);
  return { ok: iguais(calculado, deB64(partes[3])), iteracoes };
}

export function validarForcaSenha(senha: string): string | null {
  if (senha.length < 8) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (senha.length > 128) return 'Senha longa demais.';
  if (!/[A-Za-z]/.test(senha) || !/\d/.test(senha)) return 'Use letras e números na senha.';
  if (/^(.)\1+$/.test(senha) || ['12345678', 'senha123', 'password1', 'projetol1'].includes(senha.toLowerCase())) return 'Senha muito fácil de adivinhar.';
  return null;
}

/** Senha provisória legível (sem caracteres parecidos como 0/O, 1/l). */
export function senhaProvisoria(): string {
  const letras = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ';
  const numeros = '23456789';
  const r = crypto.getRandomValues(new Uint32Array(10));
  let s = '';
  for (let i = 0; i < 10; i++) s += i % 4 === 3 ? numeros[r[i] % numeros.length] : letras[r[i] % letras.length];
  return s;
}

export async function sha256Hex(texto: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function tokenAleatorio(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
