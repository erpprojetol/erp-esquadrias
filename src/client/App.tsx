import { createContext, useContext, useEffect, useState } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { api, ErroApi, type Eu } from './api';
import { Inicio } from './paginas/Inicio';
import { Usuarios } from './paginas/Usuarios';
import { Auditoria } from './paginas/Auditoria';
import { EmBreve } from './paginas/EmBreve';
import { Clientes, Cores, Fornecedores, Linhas, Materiais, Tipologias } from './paginas/cadastros/Cadastros';
import { ComposicaoTipologia } from './paginas/cadastros/ComposicaoTipologia';
import { Orcamentos } from './paginas/vendas/Orcamentos';
import { Orcamento } from './paginas/vendas/Orcamento';
import { Proposta } from './paginas/vendas/Proposta';
import { PedidoDetalhe, Pedidos } from './paginas/vendas/Pedidos';
import { Configuracoes } from './paginas/Configuracoes';
import { PainelFinanceiro } from './paginas/financeiro/Painel';
import { Lancamentos } from './paginas/financeiro/Lancamentos';
import { CustoPedido, CustosPedidos } from './paginas/gestao/Custos';
import { DrePagina } from './paginas/gestao/Dre';
import { CentrosCusto, CondicoesPagamento, ContasBancarias, PlanoContas, PrazosEntrega } from './paginas/financeiro/Contas';

const ContextoEu = createContext<Eu | null>(null);
export const useEu = () => useContext(ContextoEu)!;

interface ItemMenu {
  caminho: string;
  rotulo: string;
  modulo?: string;
  etapa?: number;
}

const MENU: { grupo: string; itens: ItemMenu[] }[] = [
  { grupo: '', itens: [{ caminho: '/', rotulo: 'Início' }] },
  {
    grupo: 'Comercial',
    itens: [
      { caminho: '/orcamentos', rotulo: 'Orçamentos', modulo: 'pedidos' },
      { caminho: '/pedidos', rotulo: 'Pedidos', modulo: 'pedidos' },
      { caminho: '/cadastros/clientes', rotulo: 'Clientes', modulo: 'cadastros' },
      { caminho: '/cadastros/condicoes', rotulo: 'Condições de pagamento', modulo: 'cadastros' },
      { caminho: '/cadastros/prazos', rotulo: 'Prazos de entrega', modulo: 'cadastros' },
    ],
  },
  {
    grupo: 'Produtos',
    itens: [
      { caminho: '/cadastros/tipologias', rotulo: 'Tipologias', modulo: 'cadastros' },
      { caminho: '/cadastros/materiais', rotulo: 'Materiais', modulo: 'cadastros' },
      { caminho: '/cadastros/linhas', rotulo: 'Linhas', modulo: 'cadastros' },
      { caminho: '/cadastros/cores', rotulo: 'Cores e acabamentos', modulo: 'cadastros' },
      { caminho: '/cadastros/fornecedores', rotulo: 'Fornecedores', modulo: 'cadastros' },
    ],
  },
  {
    grupo: 'Financeiro',
    itens: [
      { caminho: '/financeiro', rotulo: 'Painel e fluxo de caixa', modulo: 'financeiro' },
      { caminho: '/financeiro/receber', rotulo: 'Contas a receber', modulo: 'financeiro' },
      { caminho: '/financeiro/pagar', rotulo: 'Contas a pagar', modulo: 'financeiro' },
      { caminho: '/financeiro/contas', rotulo: 'Contas bancárias', modulo: 'financeiro' },
      { caminho: '/financeiro/plano-contas', rotulo: 'Plano de contas', modulo: 'financeiro' },
      { caminho: '/financeiro/centros', rotulo: 'Centros de custo', modulo: 'financeiro' },
    ],
  },
  {
    grupo: 'Resultados',
    itens: [
      { caminho: '/dre', rotulo: 'DRE', modulo: 'dre' },
      { caminho: '/custos', rotulo: 'Custo por pedido', modulo: 'custos' },
    ],
  },
  {
    grupo: 'Administração',
    itens: [
      { caminho: '/usuarios', rotulo: 'Usuários', modulo: 'usuarios' },
      { caminho: '/configuracoes', rotulo: 'Configurações', modulo: 'configuracoes' },
      { caminho: '/auditoria', rotulo: 'Auditoria', modulo: 'auditoria' },
    ],
  },
];

export function App() {
  const [eu, setEu] = useState<Eu | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<Eu>('/eu')
      .then(setEu)
      .catch((e) => setErro(e instanceof ErroApi ? e.message : 'Não foi possível conectar ao servidor.'));
  }, []);

  if (erro)
    return (
      <div className="tela-marca">
        <img src="/marca/logo-projetol-branco.svg" alt="Projetol" className="tela-marca-logo" />
        <div className="cartao tela-marca-cartao">
          <h2>Acesso negado</h2>
          <p>{erro}</p>
        </div>
      </div>
    );
  if (!eu)
    return (
      <div className="tela-marca">
        <img src="/marca/logo-projetol-branco.svg" alt="Projetol" className="tela-marca-logo carregando" />
      </div>
    );

  const visivel = (i: ItemMenu) => !i.modulo || eu.permissoes[i.modulo];
  const emBreve = MENU.flatMap((g) => g.itens).filter((i) => i.etapa && visivel(i));

  return (
    <ContextoEu.Provider value={eu}>
      <div className="layout">
        <aside className="menu">
          <NavLink to="/" className="marca" end>
            <img src="/marca/logo-projetol-branco.svg" alt="Projetol — Soluções em esquadrias" />
          </NavLink>
          {MENU.map((g) => {
            const itens = g.itens.filter(visivel);
            if (!itens.length) return null;
            return (
              <nav key={g.grupo}>
                {g.grupo && <div className="menu-grupo">{g.grupo}</div>}
                {itens.map((i) => (
                  <NavLink key={i.caminho} to={i.caminho} end={i.caminho === '/' || i.caminho === '/financeiro'}>
                    {i.rotulo}
                    {i.etapa && <span className="selo">em breve</span>}
                  </NavLink>
                ))}
              </nav>
            );
          })}
          <div className="menu-usuario">
            <span className="avatar">{eu.usuario.nome.slice(0, 1).toUpperCase()}</span>
            <div>
              <div>{eu.usuario.nome}</div>
              <small>{eu.perfilRotulo}</small>
            </div>
          </div>
        </aside>
        <main className="conteudo">
          <Routes>
            <Route path="/" element={<Inicio />} />
            {eu.permissoes.cadastros && (
              <>
                <Route path="/cadastros/clientes" element={<Clientes />} />
                <Route path="/cadastros/fornecedores" element={<Fornecedores />} />
                <Route path="/cadastros/materiais" element={<Materiais />} />
                <Route path="/cadastros/linhas" element={<Linhas />} />
                <Route path="/cadastros/cores" element={<Cores />} />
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
            {eu.permissoes.cadastros && (
              <>
                <Route path="/cadastros/condicoes" element={<CondicoesPagamento />} />
                <Route path="/cadastros/prazos" element={<PrazosEntrega />} />
              </>
            )}
            {eu.permissoes.financeiro && (
              <>
                <Route path="/financeiro" element={<PainelFinanceiro />} />
                <Route path="/financeiro/receber" element={<Lancamentos key="receber" tipo="receber" />} />
                <Route path="/financeiro/pagar" element={<Lancamentos key="pagar" tipo="pagar" />} />
                <Route path="/financeiro/contas" element={<ContasBancarias />} />
                <Route path="/financeiro/plano-contas" element={<PlanoContas />} />
                <Route path="/financeiro/centros" element={<CentrosCusto />} />
              </>
            )}
            {eu.permissoes.custos && (
              <>
                <Route path="/custos" element={<CustosPedidos />} />
                <Route path="/custos/:id" element={<CustoPedido />} />
              </>
            )}
            {eu.permissoes.dre && <Route path="/dre" element={<DrePagina />} />}
            {eu.permissoes.configuracoes && <Route path="/configuracoes" element={<Configuracoes />} />}
            {eu.permissoes.usuarios && <Route path="/usuarios" element={<Usuarios />} />}
            {eu.permissoes.auditoria && <Route path="/auditoria" element={<Auditoria />} />}
            {emBreve.map((i) => (
              <Route key={i.caminho} path={i.caminho} element={<EmBreve titulo={i.rotulo} etapa={i.etapa!} />} />
            ))}
            <Route path="*" element={<EmBreve titulo="Página não encontrada" />} />
          </Routes>
        </main>
      </div>
    </ContextoEu.Provider>
  );
}
