import type { Perfil } from './tipos';

/**
 * Módulos do ERP. Cada etapa nova adiciona o seu aqui.
 * ":ler" dá acesso somente leitura; o nome sozinho dá leitura e escrita.
 */
export const MODULOS = [
  'usuarios',
  'auditoria',
  'cadastros',
  'pedidos',
  'financeiro',
  'custos',
  'dre',
  'configuracoes',
] as const;

export type Modulo = (typeof MODULOS)[number];
export type Permissao = Modulo | `${Modulo}:ler`;

export const PERFIS: Record<Perfil, { rotulo: string; permissoes: Permissao[] }> = {
  admin: { rotulo: 'Administrador', permissoes: [...MODULOS] },
  financeiro: {
    rotulo: 'Financeiro',
    permissoes: ['financeiro', 'dre', 'custos:ler', 'pedidos:ler', 'cadastros:ler'],
  },
  comercial: { rotulo: 'Comercial', permissoes: ['pedidos', 'cadastros'] },
  producao: { rotulo: 'Produção', permissoes: ['pedidos:ler', 'custos', 'cadastros:ler'] },
};

export function pode(perfil: Perfil, modulo: Modulo, escrita: boolean): boolean {
  const lista = PERFIS[perfil]?.permissoes ?? [];
  if (lista.includes(modulo)) return true;
  return !escrita && lista.includes(`${modulo}:ler`);
}

export function permissoesDe(perfil: Perfil): Record<Modulo, 'escrita' | 'leitura' | null> {
  const r = {} as Record<Modulo, 'escrita' | 'leitura' | null>;
  for (const m of MODULOS) r[m] = pode(perfil, m, true) ? 'escrita' : pode(perfil, m, false) ? 'leitura' : null;
  return r;
}
