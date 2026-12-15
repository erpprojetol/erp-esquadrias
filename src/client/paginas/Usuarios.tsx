import { useEffect, useState, type FormEvent } from 'react';
import { api, ErroApi, ROTULOS_PERFIL, type Perfil, type Usuario } from '../api';
import { useEu } from '../App';

const PERFIS = Object.keys(ROTULOS_PERFIL) as Perfil[];

export function Usuarios() {
  const eu = useEu();
  const [lista, setLista] = useState<Usuario[]>([]);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [form, setForm] = useState({ nome: '', email: '', perfil: 'comercial' as Perfil });

  const carregar = () => api.get<Usuario[]>('/usuarios').then(setLista);
  useEffect(() => {
    carregar();
  }, []);

  const falhou = (e: unknown) => setMsg({ tipo: 'erro', texto: e instanceof ErroApi ? e.message : 'Erro inesperado.' });

  async function criar(ev: FormEvent) {
    ev.preventDefault();
    try {
      await api.post('/usuarios', form);
      setForm({ nome: '', email: '', perfil: 'comercial' });
      setMsg({ tipo: 'ok', texto: 'Usuário cadastrado. Inclua o e-mail dele também na política do Cloudflare Access.' });
      carregar();
    } catch (e) {
      falhou(e);
    }
  }

  async function alterar(u: Usuario, mudanca: Partial<{ perfil: Perfil; ativo: boolean }>) {
    try {
      await api.patch(`/usuarios/${u.id}`, mudanca);
      setMsg(null);
      carregar();
    } catch (e) {
      falhou(e);
    }
  }

  return (
    <>
      <h1>Usuários</h1>
      {msg && <div className={`aviso ${msg.tipo}`}>{msg.texto}</div>}

      <form className="cartao form-linha" onSubmit={criar}>
        <label>
          Nome
          <input required minLength={2} maxLength={120} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
        </label>
        <label>
          E-mail
          <input required type="email" maxLength={200} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </label>
        <label>
          Perfil
          <select value={form.perfil} onChange={(e) => setForm({ ...form, perfil: e.target.value as Perfil })}>
            {PERFIS.map((p) => <option key={p} value={p}>{ROTULOS_PERFIL[p]}</option>)}
          </select>
        </label>
        <button type="submit">Adicionar</button>
      </form>

      <table className="tabela">
        <thead>
          <tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Situação</th><th></th></tr>
        </thead>
        <tbody>
          {lista.map((u) => (
            <tr key={u.id} className={u.ativo ? '' : 'inativo'}>
              <td>{u.nome}{u.id === eu.usuario.id && <span className="selo">você</span>}</td>
              <td>{u.email}</td>
              <td>
                <select value={u.perfil} onChange={(e) => alterar(u, { perfil: e.target.value as Perfil })}>
                  {PERFIS.map((p) => <option key={p} value={p}>{ROTULOS_PERFIL[p]}</option>)}
                </select>
              </td>
              <td>{u.ativo ? 'Ativo' : 'Desativado'}</td>
              <td>
                <button className="secundario" onClick={() => alterar(u, { ativo: !u.ativo })}>
                  {u.ativo ? 'Desativar' : 'Reativar'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
