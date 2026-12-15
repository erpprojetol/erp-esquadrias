import { useEffect, useState, type FormEvent } from 'react';
import { Copy, KeyRound, UserPlus } from 'lucide-react';
import { api, ErroApi, ROTULOS_PERFIL, type Perfil, type Usuario } from '../api';
import { useEu } from '../App';
import { Modal } from '../componentes/Modal';
import { avisar } from '../componentes/Toast';

const PERFIS = Object.keys(ROTULOS_PERFIL) as Perfil[];
const DESCRICAO_PERFIL: Record<Perfil, string> = {
  admin: 'Acesso total, inclusive usuários e configurações.',
  financeiro: 'Financeiro, DRE e custos; vê pedidos e cadastros.',
  comercial: 'Orçamentos, pedidos e cadastros.',
  producao: 'Vê pedidos e cadastros; lança custos de obra.',
};

export function Usuarios() {
  const eu = useEu();
  const [lista, setLista] = useState<Usuario[]>([]);
  const [novo, setNovo] = useState(false);
  const [senhaGerada, setSenhaGerada] = useState<{ nome: string; email: string; senha: string } | null>(null);

  const carregar = () => api.get<Usuario[]>('/usuarios').then(setLista);
  useEffect(() => {
    carregar();
  }, []);

  async function alterar(u: Usuario, mudanca: Partial<{ perfil: Perfil; ativo: boolean }>) {
    try {
      await api.patch(`/usuarios/${u.id}`, mudanca);
      avisar('Usuário atualizado.');
      carregar();
    } catch (e) {
      avisar(e instanceof ErroApi ? e.message : 'Erro inesperado.', 'erro');
    }
  }

  async function redefinir(u: Usuario) {
    if (!confirm(`Gerar uma nova senha provisória para ${u.nome}? A senha atual deixa de funcionar.`)) return;
    const r = await api.post<{ senha_provisoria: string }>(`/usuarios/${u.id}/redefinir-senha`, {});
    setSenhaGerada({ nome: u.nome, email: u.email, senha: r.senha_provisoria });
    carregar();
  }

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>Usuários</h1>
          <p className="sub">Cada pessoa entra com o próprio e-mail e senha. O perfil define o que ela pode ver e alterar.</p>
        </div>
        <button onClick={() => setNovo(true)}><UserPlus size={16} /> Novo usuário</button>
      </div>

      <table className="tabela">
        <thead>
          <tr><th>Usuário</th><th>Perfil</th><th>Último acesso</th><th>Situação</th><th /></tr>
        </thead>
        <tbody>
          {lista.map((u) => (
            <tr key={u.id} className={u.ativo ? '' : 'inativo'}>
              <td>
                <strong>{u.nome}</strong>{u.id === eu.usuario.id && <span className="selo">você</span>}
                <small className="linha2">{u.email}</small>
              </td>
              <td>
                <select value={u.perfil} onChange={(e) => alterar(u, { perfil: e.target.value as Perfil })} aria-label="Perfil">
                  {PERFIS.map((p) => <option key={p} value={p}>{ROTULOS_PERFIL[p]}</option>)}
                </select>
              </td>
              <td className="suave">
                {u.ultimo_acesso ? new Date(u.ultimo_acesso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Nunca entrou'}
                {!!u.trocar_senha && <small className="linha2">Com senha provisória</small>}
                {!u.tem_senha && <small className="linha2">Sem senha definida</small>}
              </td>
              <td>{u.ativo ? <span className="situacao aprovado">Ativo</span> : <span className="situacao cancelado">Desativado</span>}</td>
              <td className="direita" style={{ whiteSpace: 'nowrap' }}>
                <button className="secundario pequeno-botao" onClick={() => redefinir(u)}><KeyRound size={13} /> Nova senha</button>{' '}
                <button className="secundario pequeno-botao" onClick={() => alterar(u, { ativo: !u.ativo })}>{u.ativo ? 'Desativar' : 'Reativar'}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {novo && (
        <NovoUsuario
          aoFechar={() => setNovo(false)}
          aoCriar={(u, senha) => {
            setNovo(false);
            setSenhaGerada({ nome: u.nome, email: u.email, senha });
            carregar();
          }}
        />
      )}
      {senhaGerada && (
        <Modal titulo="Senha provisória" aoFechar={() => setSenhaGerada(null)} rodape={<><span className="espaco" /><button onClick={() => setSenhaGerada(null)}>Pronto</button></>}>
          <p>Envie para <strong>{senhaGerada.nome}</strong> ({senhaGerada.email}). No primeiro acesso, o sistema pede para criar uma senha pessoal.</p>
          <div className="senha-gerada">
            <code>{senhaGerada.senha}</code>
            <button className="secundario pequeno-botao" onClick={() => navigator.clipboard.writeText(senhaGerada.senha).then(() => avisar('Senha copiada.'))}>
              <Copy size={13} /> Copiar
            </button>
          </div>
          <p className="suave pequeno">Esta senha não será mostrada de novo. Se perder, gere outra pelo botão “Nova senha”.</p>
        </Modal>
      )}
    </>
  );
}

function NovoUsuario({ aoFechar, aoCriar }: { aoFechar: () => void; aoCriar: (u: Usuario, senha: string) => void }) {
  const [f, setF] = useState({ nome: '', email: '', perfil: 'comercial' as Perfil });
  const [erro, setErro] = useState<string | null>(null);
  async function criar(e: FormEvent) {
    e.preventDefault();
    try {
      const r = await api.post<{ usuario: Usuario; senha_provisoria: string }>('/usuarios', f);
      aoCriar(r.usuario, r.senha_provisoria);
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao criar.');
    }
  }
  return (
    <Modal
      titulo="Novo usuário"
      aoFechar={aoFechar}
      rodape={<><span className="espaco" /><button className="secundario" onClick={aoFechar}>Cancelar</button><button type="submit" form="form-usuario">Criar usuário</button></>}
    >
      {erro && <div className="aviso erro">{erro}</div>}
      <form id="form-usuario" className="grade-campos" onSubmit={criar}>
        <label className="campo inteira">Nome<input required minLength={2} maxLength={120} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} autoFocus /></label>
        <label className="campo inteira">E-mail<input required type="email" maxLength={200} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="nome@empresa.com.br" /></label>
        <div className="campo inteira">
          <span style={{ fontSize: '0.82rem', fontWeight: 500 }}>Perfil</span>
          {PERFIS.map((p) => (
            <label key={p} className="check-inline" style={{ alignItems: 'flex-start', padding: '0.35rem 0' }}>
              <input type="radio" name="perfil" checked={f.perfil === p} onChange={() => setF({ ...f, perfil: p })} />
              <span><strong>{ROTULOS_PERFIL[p]}</strong><small className="linha2">{DESCRICAO_PERFIL[p]}</small></span>
            </label>
          ))}
        </div>
      </form>
      <p className="suave pequeno">Uma senha provisória será gerada para você repassar.</p>
    </Modal>
  );
}
