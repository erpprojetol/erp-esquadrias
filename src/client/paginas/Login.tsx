import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, LoaderCircle, Lock, Mail, User } from 'lucide-react';
import { api, ErroApi } from '../api';

export type ModoLogin = 'entrar' | 'definir' | 'primeiro' | 'trocar';

export function CampoSenha(p: { valor: string; onChange: (v: string) => void; placeholder?: string; autoComplete: string; id?: string; autoFocus?: boolean }) {
  const [ver, setVer] = useState(false);
  return (
    <div className="senha-campo">
      <input
        id={p.id}
        type={ver ? 'text' : 'password'}
        value={p.valor}
        onChange={(e) => p.onChange(e.target.value)}
        placeholder={p.placeholder}
        autoComplete={p.autoComplete}
        autoFocus={p.autoFocus}
        required
        maxLength={128}
      />
      <button type="button" className="icone" onClick={() => setVer(!ver)} aria-label={ver ? 'Ocultar senha' : 'Mostrar senha'}>
        {ver ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

const DICA_SENHA = 'Mínimo de 8 caracteres, com letras e números.';

export function Login({ modo, email: emailInicial, aoEntrar }: { modo: ModoLogin; email?: string | null; aoEntrar: () => void }) {
  const [email, setEmail] = useState(emailInicial ?? '');
  const [nome, setNome] = useState('');
  const [senha, setSenha] = useState('');
  const [nova, setNova] = useState('');
  const [confirma, setConfirma] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const titulos: Record<ModoLogin, [string, string]> = {
    entrar: ['Entrar', 'Acesse com seu e-mail e senha.'],
    definir: ['Crie sua senha', `Defina a senha de acesso para ${emailInicial}. Depois disso o login passa a ser por e-mail e senha.`],
    primeiro: ['Primeiro acesso', 'Crie a conta do administrador do sistema.'],
    trocar: ['Troque sua senha', 'Você entrou com uma senha provisória. Crie uma senha pessoal para continuar.'],
  };

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (modo !== 'entrar' && (modo === 'trocar' ? nova : senha) !== confirma) return setErro('As senhas não conferem.');
    setEnviando(true);
    try {
      if (modo === 'entrar') await api.post('/auth/entrar', { email, senha });
      if (modo === 'definir') await api.post('/auth/definir-senha', { senha });
      if (modo === 'primeiro') await api.post('/auth/primeiro-acesso', { email, nome, senha });
      if (modo === 'trocar') await api.post('/auth/alterar-senha', { atual: senha, nova });
      aoEntrar();
    } catch (err) {
      setErro(err instanceof ErroApi ? (err.detalhes?.[0]?.mensagem ?? err.message) : 'Não foi possível conectar.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="tela-login">
      <div className="caixa-login">
        <img src="/marca/logo-projetol-escuro.svg" alt="Projetol" />
        <div className="cartao">
          <h1>{titulos[modo][0]}</h1>
          <p className="sub" style={{ margin: 0 }}>{titulos[modo][1]}</p>
          <form onSubmit={enviar}>
            {erro && <div className="aviso erro" role="alert">{erro}</div>}
            {modo === 'primeiro' && (
              <label>
                Seu nome
                <div className="campo-icone"><User size={16} /><input value={nome} onChange={(e) => setNome(e.target.value)} required minLength={2} maxLength={120} autoComplete="name" /></div>
              </label>
            )}
            {(modo === 'entrar' || modo === 'primeiro') && (
              <label>
                E-mail
                <div className="campo-icone">
                  <Mail size={16} />
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" autoFocus placeholder="voce@empresa.com.br" />
                </div>
              </label>
            )}
            {modo === 'trocar' && (
              <label>Senha provisória<CampoSenha valor={senha} onChange={setSenha} autoComplete="current-password" autoFocus /></label>
            )}
            <label>
              {modo === 'entrar' ? 'Senha' : 'Nova senha'}
              {modo === 'trocar' ? (
                <CampoSenha valor={nova} onChange={setNova} autoComplete="new-password" />
              ) : (
                <CampoSenha valor={senha} onChange={setSenha} autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'} autoFocus={modo === 'definir'} />
              )}
              {modo !== 'entrar' && <small className="suave">{DICA_SENHA}</small>}
            </label>
            {modo !== 'entrar' && (
              <label>Confirme a nova senha<CampoSenha valor={confirma} onChange={setConfirma} autoComplete="new-password" /></label>
            )}
            <button type="submit" disabled={enviando}>
              {enviando ? <LoaderCircle size={16} className="girando" /> : <Lock size={15} />}
              {modo === 'entrar' ? 'Entrar' : 'Salvar senha e entrar'}
            </button>
          </form>
        </div>
        <p className="rodape">{modo === 'entrar' ? 'Esqueceu a senha? Peça ao administrador para gerar uma nova.' : 'Sua senha é guardada de forma criptografada.'}</p>
      </div>
    </div>
  );
}
