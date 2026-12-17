import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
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
  const [params, setParams] = useSearchParams();
  const [novo, setNovo] = useState(() => !!params.get('novo'));
  const [senhaGerada, setSenhaGerada] = useState<{ nome: string; email: string; senha: string | null } | null>(null);
  useEffect(() => {
    if (params.get('novo')) setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const carregar = () => api.get<Usuario[]>('/usuarios').then(setLista);
  useEffect(() => {
    carregar();
  }, []);

  async function alterar(u: Usuario, mudanca: Partial<{ perfil: Perfil; ativo: boolean; comissao_percentual: number }>) {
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
          <tr><th>Usuário</th><th>Perfil</th><th>Comissão</th><th>Último acesso</th><th>Situação</th><th /></tr>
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
              <td>
                <span className="campo-porcento">
                  <input
                    key={`${u.id}-${u.comissao_percentual}`}
                    defaultValue={u.comissao_percentual ? String(u.comissao_percentual).replace('.', ',') : ''}
                    inputMode="decimal"
                    placeholder="0"
                    aria-label={`Comissão de ${u.nome} (%)`}
                    onBlur={(e) => {
                      const v = Number(e.target.value.replace(',', '.') || 0);
                      if (Number.isNaN(v) || v < 0 || v > 50) return avisar('Comissão deve ficar entre 0 e 50%.', 'erro');
                      if (v !== (u.comissao_percentual ?? 0)) alterar(u, { comissao_percentual: v });
                    }}
                  />
                  %
                </span>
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
      {senhaGerada && <AcessoCriado {...senhaGerada} aoFechar={() => setSenhaGerada(null)} />}
    </>
  );
}

/** Mostra os dados de acesso prontos para enviar por WhatsApp ou e-mail. */
function AcessoCriado({ nome, email, senha, aoFechar }: { nome: string; email: string; senha: string | null; aoFechar: () => void }) {
  const site = window.location.origin;
  const mensagem = `Olá, ${nome.split(' ')[0]}! Seu acesso ao Projetol ERP está pronto.\n\nEndereço: ${site}\nE-mail: ${email}\n${senha ? `Senha provisória: ${senha}\n\nNo primeiro acesso, o sistema vai pedir para você criar uma senha pessoal.` : 'Senha: a que combinamos.'}`;
  const copiar = (t: string, aviso: string) => navigator.clipboard.writeText(t).then(() => avisar(aviso));
  return (
    <Modal titulo="Usuário criado" aoFechar={aoFechar} rodape={<><span className="espaco" /><button onClick={aoFechar}>Pronto</button></>}>
      <p>Envie os dados de acesso para <strong>{nome}</strong>:</p>
      <div className="mensagem-acesso">{mensagem}</div>
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button className="secundario pequeno-botao" onClick={() => copiar(mensagem, 'Mensagem copiada.')}><Copy size={13} /> Copiar mensagem</button>
        <a className="botao secundario pequeno-botao" href={`https://wa.me/?text=${encodeURIComponent(mensagem)}`} target="_blank" rel="noreferrer">Enviar pelo WhatsApp</a>
        {senha && <button className="secundario pequeno-botao" onClick={() => copiar(senha, 'Senha copiada.')}><KeyRound size={13} /> Copiar só a senha</button>}
      </div>
      {senha && <p className="suave pequeno">Esta senha não será mostrada de novo. Se perder, gere outra pelo botão “Nova senha”.</p>}
    </Modal>
  );
}

function NovoUsuario({ aoFechar, aoCriar }: { aoFechar: () => void; aoCriar: (u: Usuario, senha: string | null) => void }) {
  const [f, setF] = useState({ nome: '', email: '', perfil: 'comercial' as Perfil });
  const [modoSenha, setModoSenha] = useState<'gerar' | 'definir'>('gerar');
  const [senha, setSenha] = useState('');
  const [trocar, setTrocar] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  async function criar(e: FormEvent) {
    e.preventDefault();
    if (modoSenha === 'definir' && senha.length < 8) return setErro('A senha precisa ter pelo menos 8 caracteres.');
    try {
      const r = await api.post<{ usuario: Usuario; senha_provisoria: string | null }>('/usuarios', {
        ...f,
        ...(modoSenha === 'definir' ? { senha, trocar_senha: trocar } : {}),
      });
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
        <div className="campo inteira senha-escolha">
          <span style={{ fontSize: '0.82rem', fontWeight: 500 }}>Senha</span>
          <div className="segmentado">
            <button type="button" className={modoSenha === 'gerar' ? 'ativa' : ''} onClick={() => setModoSenha('gerar')}>Gerar senha provisória</button>
            <button type="button" className={modoSenha === 'definir' ? 'ativa' : ''} onClick={() => setModoSenha('definir')}>Eu defino a senha</button>
          </div>
          {modoSenha === 'definir' ? (
            <>
              <input type="text" value={senha} onChange={(e) => setSenha(e.target.value)} minLength={8} maxLength={128} placeholder="Mínimo de 8 caracteres" autoComplete="new-password" />
              <label className="check-inline"><input type="checkbox" checked={trocar} onChange={(e) => setTrocar(e.target.checked)} /> Pedir para a pessoa trocar no primeiro acesso</label>
            </>
          ) : (
            <small className="suave">O sistema cria uma senha segura e mostra uma mensagem pronta para você enviar.</small>
          )}
        </div>
      </form>
    </Modal>
  );
}
