import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentType } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import {
  AppWindow, ChartColumn, ChevronsUpDown, Columns3, FileText, Keyboard, Landmark, Layers,
  LayoutDashboard, LogOut, Coins, HardHat, ArrowLeftRight, Sparkles, BadgePercent, Target, Menu, X, GraduationCap, UserPlus, KeyRound, Search, Settings, TrendingUp, Users, Wallet,
} from 'lucide-react';
import { api, type Eu } from './api';
import { Login, type ModoLogin } from './paginas/Login';
import { Inicio } from './paginas/Inicio';
import { EmBreve } from './paginas/EmBreve';
import { Materiais, Tipologias } from './paginas/cadastros/Cadastros';
import { Contatos } from './paginas/cadastros/Contatos';
import { ComposicaoTipologia } from './paginas/cadastros/ComposicaoTipologia';
import { Orcamentos } from './paginas/vendas/Orcamentos';
import { Orcamento } from './paginas/vendas/Orcamento';
import { Proposta } from './paginas/vendas/Proposta';
import { PedidoDetalhe, Pedidos } from './paginas/vendas/Pedidos';
import { PainelFinanceiro } from './paginas/financeiro/Painel';
import { AbrirLancamento, Lancamentos } from './paginas/financeiro/Lancamentos';
import { RelatorioContas } from './paginas/financeiro/Relatorio';
import { Comissoes } from './paginas/financeiro/Comissoes';
import { RelatorioPessoa } from './paginas/financeiro/RelatorioPessoa';
import { Vendas } from './paginas/gestao/Vendas';
import { Excluidos } from './paginas/vendas/Excluidos';
import { FuncionarioDetalhe, Funcionarios, ImportarRecibos } from './paginas/financeiro/Funcionarios';
import { ContasBancarias } from './paginas/financeiro/Contas';
import { CustoPedido, CustosPedidos } from './paginas/gestao/Custos';
import { PaginaCustosProducao } from './paginas/gestao/CustosProducao';
import { DrePagina } from './paginas/gestao/Dre';
import { ConfiguracoesHub } from './paginas/ConfiguracoesHub';
import { AjudaAtalhos, Paleta, useAtalhos } from './componentes/Paleta';
import { Tutorial } from './componentes/Tutorial';
import { Novidades, VERSAO_NOVIDADES } from './componentes/Novidades';
import { Toasts } from './componentes/Toast';

const ContextoEu = createContext<Eu | null>(null);
export const useEu = () => useContext(ContextoEu)!;

type Icone = ComponentType<{ size?: number }>;
interface ItemMenu { caminho: string; rotulo: string; icone: Icone; modulo?: string; exato?: boolean }

const MENU: { grupo: string; itens: ItemMenu[] }[] = [
  { grupo: '', itens: [{ caminho: '/', rotulo: 'Início', icone: LayoutDashboard, exato: true }] },
  {
    grupo: 'Comercial',
    itens: [
      { caminho: '/orcamentos', rotulo: 'Orçamentos', icone: FileText, modulo: 'pedidos' },
      { caminho: '/pedidos', rotulo: 'Produção', icone: Columns3, modulo: 'pedidos' },
      { caminho: '/producao/custos', rotulo: 'Custos da produção', icone: Coins, modulo: 'custos' },
      { caminho: '/cadastros/clientes', rotulo: 'Clientes e fornecedores', icone: Users, modulo: 'cadastros' },
    ],
  },
  {
    grupo: 'Produtos',
    itens: [
      { caminho: '/cadastros/tipologias', rotulo: 'Tipologias', icone: AppWindow, modulo: 'cadastros' },
      { caminho: '/cadastros/materiais', rotulo: 'Materiais', icone: Layers, modulo: 'cadastros' },
    ],
  },
  {
    grupo: 'Financeiro',
    itens: [
      { caminho: '/financeiro', rotulo: 'Visão geral', icone: Wallet, modulo: 'financeiro', exato: true },
      { caminho: '/financeiro/lancamentos', rotulo: 'Lançamentos', icone: ArrowLeftRight, modulo: 'financeiro' },
      { caminho: '/financeiro/contas', rotulo: 'Contas bancárias', icone: Landmark, modulo: 'financeiro' },
      { caminho: '/financeiro/comissoes', rotulo: 'Comissões', icone: BadgePercent, modulo: 'financeiro' },
      { caminho: '/funcionarios', rotulo: 'Funcionários', icone: HardHat, modulo: 'financeiro' },
    ],
  },
  {
    grupo: 'Resultados',
    itens: [
      { caminho: '/vendas', rotulo: 'Vendas e metas', icone: Target, modulo: 'pedidos' },
      { caminho: '/dre', rotulo: 'DRE', icone: TrendingUp, modulo: 'dre' },
      { caminho: '/custos', rotulo: 'Custo por pedido', icone: ChartColumn, modulo: 'custos' },
    ],
  },
];

export function App() {
  const [eu, setEu] = useState<Eu | null>(null);
  const [tela, setTela] = useState<{ modo: 'carregando' | 'app' } | { modo: ModoLogin; email?: string | null }>({ modo: 'carregando' });

  const iniciar = useCallback(async () => {
    try {
      const est = await api.get<{ logado: boolean; trocar_senha?: boolean; primeiro_acesso?: boolean; definir_senha_email?: string | null }>('/auth/estado');
      if (!est.logado) {
        if (est.definir_senha_email) return setTela({ modo: 'definir', email: est.definir_senha_email });
        return setTela({ modo: est.primeiro_acesso ? 'primeiro' : 'entrar' });
      }
      const dados = await api.get<Eu>('/eu');
      setEu(dados);
      setTela(dados.trocar_senha ? { modo: 'trocar' } : { modo: 'app' });
    } catch {
      setTela({ modo: 'entrar' });
    }
  }, []);

  useEffect(() => {
    iniciar();
    const expirou = () => { setEu(null); setTela({ modo: 'entrar' }); };
    window.addEventListener('erp-sessao-expirada', expirou);
    return () => window.removeEventListener('erp-sessao-expirada', expirou);
  }, [iniciar]);

  if (tela.modo === 'carregando') return <div className="tela-marca"><img src="/marca/logo-projetol-escuro.svg" alt="Carregando" /></div>;
  if (tela.modo !== 'app' || !eu) return <Login key={tela.modo} modo={tela.modo as ModoLogin} email={'email' in tela ? tela.email : null} aoEntrar={iniciar} />;

  return (
    <ContextoEu.Provider value={eu}>
      <Casca aoSair={async () => { await api.post('/auth/sair', {}); setEu(null); setTela({ modo: 'entrar' }); }} />
    </ContextoEu.Provider>
  );
}

function Casca({ aoSair }: { aoSair: () => void }) {
  const eu = useEu();
  const [paleta, setPaleta] = useState(false);
  const [ajuda, setAjuda] = useState(false);
  const [tutorial, setTutorial] = useState(!!eu.mostrar_tutorial);
  // Quem já usa o sistema vê as novidades; quem está começando vê o tutorial (e já conhece tudo por ele).
  const [novidades, setNovidades] = useState(!eu.mostrar_tutorial && (eu.novidades_vistas ?? '') < VERSAO_NOVIDADES);
  const [menuUsuario, setMenuUsuario] = useState(false);
  const [menuMovel, setMenuMovel] = useState(false);
  const local = useLocation();
  const refUsuario = useRef<HTMLDivElement>(null);
  const abrirPaleta = useCallback(() => setPaleta(true), []);
  const abrirAjuda = useCallback(() => setAjuda(true), []);
  useAtalhos(abrirPaleta, abrirAjuda);

  useEffect(() => { setMenuUsuario(false); setMenuMovel(false); }, [local.pathname, local.search]);
  useEffect(() => {
    if (!menuUsuario) return;
    const fora = (e: MouseEvent) => !refUsuario.current?.contains(e.target as Node) && setMenuUsuario(false);
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [menuUsuario]);

  const visivel = (i: ItemMenu) => !i.modulo || eu.permissoes[i.modulo];
  const iniciais = eu.usuario.nome.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');
  const mac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);

  return (
    <div className="layout">
      <header className="topo-movel nao-imprimir">
        <button className="icone" onClick={() => setMenuMovel(!menuMovel)} aria-label={menuMovel ? 'Fechar menu' : 'Abrir menu'} aria-expanded={menuMovel}>
          {menuMovel ? <X size={22} /> : <Menu size={22} />}
        </button>
        <NavLink to="/" end><img src="/marca/logo-projetol-escuro.svg" alt="Projetol — início" /></NavLink>
        <button className="icone" onClick={abrirPaleta} aria-label="Buscar"><Search size={20} /></button>
      </header>
      <aside className={`menu nao-imprimir ${menuMovel ? 'aberto' : ''}`}>
        <NavLink to="/" className="marca" end>
          <img src="/marca/logo-projetol-escuro.svg" alt="Projetol — início" />
        </NavLink>
        <button className="menu-busca" onClick={abrirPaleta}>
          <Search size={15} /> Buscar… <kbd>{mac ? '⌘' : 'Ctrl'} K</kbd>
        </button>
        {MENU.map((g) => {
          const itens = g.itens.filter(visivel);
          if (!itens.length) return null;
          return (
            <nav key={g.grupo} aria-label={g.grupo || 'Principal'}>
              {g.grupo && <div className="menu-grupo">{g.grupo}</div>}
              {itens.map((i) => (
                <NavLink key={i.caminho} to={i.caminho} end={i.exato}>
                  <i.icone size={17} />
                  {i.rotulo}
                </NavLink>
              ))}
            </nav>
          );
        })}
        <div className="menu-rodape">
          <NavLink to="/configuracoes"><Settings size={17} /> Configurações</NavLink>
          <div className="menu-usuario" ref={refUsuario}>
            {menuUsuario && (
              <div className="popover">
                <NavLink to="/configuracoes/minha-conta" style={{ textDecoration: 'none' }}>
                  <button><KeyRound size={15} /> Alterar minha senha</button>
                </NavLink>
                <button onClick={() => { setMenuUsuario(false); setNovidades(true); }}><Sparkles size={15} /> Novidades</button>
                <button onClick={() => { setMenuUsuario(false); setTutorial(true); }}><GraduationCap size={15} /> Tutorial do sistema</button>
                {eu.usuario.perfil === 'admin' && (
                  <NavLink to="/configuracoes/usuarios" style={{ textDecoration: 'none' }}>
                    <button><UserPlus size={15} /> Usuários e acessos</button>
                  </NavLink>
                )}
                <button onClick={() => { setMenuUsuario(false); abrirAjuda(); }}><Keyboard size={15} /> Atalhos de teclado</button>
                <button onClick={aoSair}><LogOut size={15} /> Sair</button>
              </div>
            )}
            <button onClick={() => setMenuUsuario(!menuUsuario)} aria-expanded={menuUsuario}>
              <span className="avatar">{iniciais}</span>
              <span>
                <span className="nome">{eu.usuario.nome}</span>
                <small>{eu.perfilRotulo}</small>
              </span>
              <ChevronsUpDown size={15} className="ic-mais" />
            </button>
          </div>
        </div>
      </aside>

      <main className="conteudo">
        <Routes>
          <Route path="/" element={<Inicio />} />
          {eu.permissoes.cadastros && (
            <>
              <Route path="/cadastros/clientes" element={<Contatos key="c" />} />
              <Route path="/cadastros/fornecedores" element={<Contatos key="f" />} />
              <Route path="/cadastros/materiais" element={<Materiais />} />
              <Route path="/cadastros/tipologias" element={<Tipologias />} />
              <Route path="/cadastros/tipologias/:id" element={<ComposicaoTipologia />} />
            </>
          )}
          {eu.permissoes.pedidos && (
            <>
              <Route path="/orcamentos" element={<Orcamentos />} />
              <Route path="/orcamentos/:id" element={<Orcamento />} />
              <Route path="/orcamentos/:id/proposta" element={<Proposta />} />
              <Route path="/pedidos" element={<Pedidos />} />
              <Route path="/pedidos/:id" element={<PedidoDetalhe />} />
            </>
          )}
          {eu.permissoes.financeiro && (
            <>
              <Route path="/financeiro" element={<PainelFinanceiro />} />
              <Route path="/financeiro/lancamentos" element={<Lancamentos key="todos" />} />
              <Route path="/financeiro/receber" element={<Lancamentos key="receber" tipo="receber" />} />
              <Route path="/financeiro/pagar" element={<Lancamentos key="pagar" tipo="pagar" />} />
              <Route path="/financeiro/lancamento/:id" element={<AbrirLancamento />} />
              <Route path="/financeiro/relatorio" element={<RelatorioContas />} />
              <Route path="/financeiro/comissoes" element={<Comissoes />} />
              <Route path="/financeiro/conciliacao" element={<Navigate to="/financeiro/contas" replace />} />
              <Route path="/financeiro/relatorio-pessoa" element={<RelatorioPessoa />} />
              <Route path="/vendas" element={<Vendas />} />
              <Route path="/pedidos/excluidos" element={<Excluidos />} />
              <Route path="/funcionarios" element={<Funcionarios />} />
              <Route path="/funcionarios/folha" element={<Navigate to="/funcionarios" replace />} />
              <Route path="/funcionarios/importar" element={<ImportarRecibos />} />
              <Route path="/funcionarios/:id" element={<FuncionarioDetalhe />} />
              <Route path="/financeiro/contas" element={<ContasBancarias />} />
            </>
          )}
          {eu.permissoes.custos && (
            <>
              <Route path="/producao/custos" element={<PaginaCustosProducao />} />
              <Route path="/custos" element={<CustosPedidos />} />
              <Route path="/custos/:id" element={<CustoPedido />} />
            </>
          )}
          {eu.permissoes.dre && <Route path="/dre" element={<DrePagina />} />}
          <Route path="/configuracoes/*" element={<ConfiguracoesHub />} />
          {/* Endereços antigos */}
          <Route path="/usuarios" element={<Navigate to="/configuracoes/usuarios" replace />} />
          <Route path="/auditoria" element={<Navigate to="/configuracoes/auditoria" replace />} />
          <Route path="/cadastros/linhas" element={<Navigate to="/configuracoes/linhas" replace />} />
          <Route path="/cadastros/cores" element={<Navigate to="/configuracoes/cores" replace />} />
          <Route path="/cadastros/condicoes" element={<Navigate to="/configuracoes/condicoes" replace />} />
          <Route path="/cadastros/prazos" element={<Navigate to="/configuracoes/prazos" replace />} />
          <Route path="/financeiro/plano-contas" element={<Navigate to="/configuracoes/plano-contas" replace />} />
          <Route path="/financeiro/centros" element={<Navigate to="/configuracoes/centros" replace />} />
          <Route path="*" element={<EmBreve titulo="Página não encontrada" />} />
        </Routes>
      </main>

      {paleta && <Paleta aoFechar={() => setPaleta(false)} />}
      {ajuda && <AjudaAtalhos aoFechar={() => setAjuda(false)} />}
      {tutorial && <Tutorial aoFechar={() => setTutorial(false)} />}
      {novidades && !tutorial && <Novidades aoFechar={() => setNovidades(false)} />}
      <Toasts />
    </div>
  );
}
