export class ErroApi extends Error {
  constructor(public status: number, mensagem: string, public detalhes?: { campo: string; mensagem: string }[]) {
    super(mensagem);
  }
}

async function requisicao<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  const resp = await fetch(`/api${caminho}`, {
    method: metodo,
    credentials: 'same-origin',
    headers: corpo === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const dados = await resp.json().catch(() => ({}));
  if (resp.status === 401 && dados.codigo === 'nao_autenticado') window.dispatchEvent(new Event('erp-sessao-expirada'));
  if (!resp.ok) throw new ErroApi(resp.status, dados.erro ?? `Erro ${resp.status}`, dados.detalhes);
  return dados as T;
}

export const api = {
  get: <T>(caminho: string) => requisicao<T>('GET', caminho),
  post: <T>(caminho: string, corpo: unknown) => requisicao<T>('POST', caminho, corpo),
  put: <T>(caminho: string, corpo: unknown) => requisicao<T>('PUT', caminho, corpo),
  patch: <T>(caminho: string, corpo: unknown) => requisicao<T>('PATCH', caminho, corpo),
  delete: <T>(caminho: string, corpo?: unknown) => requisicao<T>('DELETE', caminho, corpo),
};

export type Perfil = 'admin' | 'financeiro' | 'comercial' | 'producao';
export type Acesso = 'escrita' | 'leitura' | null;

export interface Eu {
  usuario: { id: number; email: string; nome: string; perfil: Perfil };
  trocar_senha: boolean;
  mostrar_tutorial?: boolean;
  novidades_vistas?: string | null;
  perfilRotulo: string;
  permissoes: Record<string, Acesso>;
}

export interface Usuario {
  id: number;
  email: string;
  nome: string;
  perfil: Perfil;
  ativo: number;
  trocar_senha: number;
  tem_senha: number;
  ultimo_acesso: string | null;
  criado_em: string;
  comissao_percentual?: number;
}

export interface RegistroAuditoria {
  id: number;
  usuario_email: string;
  acao: string;
  entidade: string;
  entidade_id: string | null;
  dados_antes: string | null;
  dados_depois: string | null;
  ip: string | null;
  criado_em: string;
}

export const ROTULOS_PERFIL: Record<Perfil, string> = {
  admin: 'Administrador',
  financeiro: 'Financeiro',
  comercial: 'Comercial',
  producao: 'Produção',
};

export const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
