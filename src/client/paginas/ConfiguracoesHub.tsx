import { useState, type ComponentType, type FormEvent, type ReactElement } from 'react';
import { Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { CalendarClock, CreditCard, FolderTree, KeyRound, Palette, Rows3, ScrollText, ShieldCheck, SlidersHorizontal, Target, Users } from 'lucide-react';
import { api, ErroApi } from '../api';
import { useEu } from '../App';
import { Configuracoes } from './Configuracoes';
import { Usuarios } from './Usuarios';
import { Auditoria } from './Auditoria';
import { Cores, Linhas } from './cadastros/Cadastros';
import { CentrosCusto, CondicoesPagamento, PlanoContas, PrazosEntrega } from './financeiro/Contas';
import { CampoSenha } from './Login';
import { avisar } from '../componentes/Toast';

type Icone = ComponentType<{ size?: number }>;
interface Secao { caminho: string; rotulo: string; icone: Icone; modulo?: string; elemento: ReactElement }

const GRUPOS: { grupo: string; secoes: Secao[] }[] = [
  {
    grupo: 'Geral',
    secoes: [
      { caminho: 'geral', rotulo: 'Padrões do sistema', icone: SlidersHorizontal, modulo: 'configuracoes', elemento: <Configuracoes /> },
      { caminho: 'minha-conta', rotulo: 'Minha senha', icone: KeyRound, elemento: <MinhaConta /> },
    ],
  },
  {
    grupo: 'Comercial',
    secoes: [
      { caminho: 'condicoes', rotulo: 'Condições de pagamento', icone: CreditCard, modulo: 'cadastros', elemento: <CondicoesPagamento /> },
      { caminho: 'prazos', rotulo: 'Prazos de entrega', icone: CalendarClock, modulo: 'cadastros', elemento: <PrazosEntrega /> },
    ],
  },
  {
    grupo: 'Produtos',
    secoes: [
      { caminho: 'linhas', rotulo: 'Linhas', icone: Rows3, modulo: 'cadastros', elemento: <Linhas /> },
      { caminho: 'cores', rotulo: 'Cores e acabamentos', icone: Palette, modulo: 'cadastros', elemento: <Cores /> },
    ],
  },
  {
    grupo: 'Financeiro',
    secoes: [
      { caminho: 'plano-contas', rotulo: 'Plano de contas', icone: FolderTree, modulo: 'financeiro', elemento: <PlanoContas /> },
      { caminho: 'centros', rotulo: 'Centros de custo', icone: Target, modulo: 'financeiro', elemento: <CentrosCusto /> },
    ],
  },
  {
    grupo: 'Acesso e segurança',
    secoes: [
      { caminho: 'usuarios', rotulo: 'Usuários', icone: Users, modulo: 'usuarios', elemento: <Usuarios /> },
      { caminho: 'auditoria', rotulo: 'Auditoria', icone: ScrollText, modulo: 'auditoria', elemento: <Auditoria /> },
    ],
  },
];

/** Tudo o que é configuração fica aqui, fora do menu do dia a dia. */
export function ConfiguracoesHub() {
  const eu = useEu();
  const permitido = (s: Secao) => !s.modulo || eu.permissoes[s.modulo];
  const todas = GRUPOS.flatMap((g) => g.secoes).filter(permitido);
  return (
    <div className="config-layout">
      <nav className="config-nav" aria-label="Configurações">
        <h1 style={{ padding: '0 0.6rem', marginBottom: '0.3rem' }}>Configurações</h1>
        {GRUPOS.map((g) => {
          const ss = g.secoes.filter(permitido);
          if (!ss.length) return null;
          return [
            <div key={g.grupo} className="grupo">{g.grupo}</div>,
            ...ss.map((s) => (
              <NavLink key={s.caminho} to={`/configuracoes/${s.caminho}`}>
                <s.icone size={16} /> {s.rotulo}
              </NavLink>
            )),
          ];
        })}
      </nav>
      <div className="config-conteudo">
        <Routes>
          <Route index element={<Navigate to={todas[0]?.caminho ?? 'minha-conta'} replace />} />
          {todas.map((s) => <Route key={s.caminho} path={s.caminho} element={s.elemento} />)}
        </Routes>
      </div>
    </div>
  );
}

function MinhaConta() {
  const eu = useEu();
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [confirma, setConfirma] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (nova !== confirma) return setErro('As senhas não conferem.');
    try {
      await api.post('/auth/alterar-senha', { atual, nova });
      setAtual(''); setNova(''); setConfirma('');
      avisar('Senha alterada. Outras sessões abertas foram encerradas.');
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao alterar a senha.');
    }
  }

  return (
    <>
      <h1>Minha senha</h1>
      <p className="sub">Conectado como {eu.usuario.email}.</p>
      <form className="cartao" onSubmit={salvar} style={{ maxWidth: 460, display: 'grid', gap: '0.9rem' }}>
        {erro && <div className="aviso erro">{erro}</div>}
        <label>Senha atual<CampoSenha valor={atual} onChange={setAtual} autoComplete="current-password" /></label>
        <label>Nova senha<CampoSenha valor={nova} onChange={setNova} autoComplete="new-password" /><small className="suave">Mínimo de 8 caracteres, com letras e números.</small></label>
        <label>Confirme a nova senha<CampoSenha valor={confirma} onChange={setConfirma} autoComplete="new-password" /></label>
        <div><button type="submit"><ShieldCheck size={15} /> Alterar senha</button></div>
      </form>
    </>
  );
}
