import { createContext, useContext, useEffect, useState } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { api, ErroApi, type Eu } from './api';
import { Inicio } from './paginas/Inicio';
import { Usuarios } from './paginas/Usuarios';
import { Auditoria } from './paginas/Auditoria';
import { EmBreve } from './paginas/EmBreve';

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
    grupo: 'Operação',
    itens: [
      { caminho: '/cadastros', rotulo: 'Cadastros', modulo: 'cadastros', etapa: 2 },
      { caminho: '/pedidos', rotulo: 'Orçamentos e pedidos', modulo: 'pedidos', etapa: 3 },
    ],
  },
  {
    grupo: 'Financeiro',
    itens: [
      { caminho: '/financeiro', rotulo: 'Contas a pagar e receber', modulo: 'financeiro', etapa: 4 },
      { caminho: '/custos', rotulo: 'Custo por pedido', modulo: 'custos', etapa: 5 },
      { caminho: '/dre', rotulo: 'DRE', modulo: 'dre', etapa: 6 },
    ],
  },
  {
    grupo: 'Administração',
    itens: [
      { caminho: '/usuarios', rotulo: 'Usuários', modulo: 'usuarios' },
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
                  <NavLink key={i.caminho} to={i.caminho} end>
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
