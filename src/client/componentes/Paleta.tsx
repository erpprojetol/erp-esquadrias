import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDownLeft, ArrowUpRight, Box, Building, Columns3, CornerDownLeft, FileText, Keyboard, Layers, LayoutDashboard,
  Plus, Receipt, Coins, Search, Settings, TrendingUp, Truck, Users, AppWindow, ChartColumn, Wallet, Landmark, BadgePercent, FileUp, Target,
} from 'lucide-react';
import { api } from '../api';
import { useEu } from '../App';
import { Modal } from './Modal';

type Icone = ComponentType<{ size?: number }>;
interface Comando { id: string; titulo: string; detalhe?: string; icone: Icone; grupo: string; ir: string; atalho?: string; modulo?: string }

/** Navegação e ações disponíveis na paleta e nos atalhos "g + letra". */
export const NAVEGACAO: Comando[] = [
  { id: 'n-inicio', titulo: 'Início', icone: LayoutDashboard, grupo: 'Ir para', ir: '/', atalho: 'g i' },
  { id: 'n-orc', titulo: 'Orçamentos', icone: FileText, grupo: 'Ir para', ir: '/orcamentos', atalho: 'g o', modulo: 'pedidos' },
  { id: 'n-prod', titulo: 'Produção (kanban)', icone: Columns3, grupo: 'Ir para', ir: '/pedidos', atalho: 'g p', modulo: 'pedidos' },
  { id: 'n-cli', titulo: 'Clientes e fornecedores', icone: Users, grupo: 'Ir para', ir: '/cadastros/clientes', atalho: 'g c', modulo: 'cadastros' },
  { id: 'n-tip', titulo: 'Tipologias', icone: AppWindow, grupo: 'Ir para', ir: '/cadastros/tipologias', atalho: 'g t', modulo: 'cadastros' },
  { id: 'n-mat', titulo: 'Materiais', icone: Layers, grupo: 'Ir para', ir: '/cadastros/materiais', atalho: 'g m', modulo: 'cadastros' },
  { id: 'n-for', titulo: 'Fornecedores', icone: Truck, grupo: 'Ir para', ir: '/cadastros/fornecedores', modulo: 'cadastros' },
  { id: 'n-fin', titulo: 'Financeiro · visão geral', icone: Wallet, grupo: 'Ir para', ir: '/financeiro', atalho: 'g f', modulo: 'financeiro' },
  { id: 'n-rec', titulo: 'Contas a receber', icone: ArrowDownLeft, grupo: 'Ir para', ir: '/financeiro/receber', atalho: 'g r', modulo: 'financeiro' },
  { id: 'n-pag', titulo: 'Contas a pagar', icone: ArrowUpRight, grupo: 'Ir para', ir: '/financeiro/pagar', atalho: 'g a', modulo: 'financeiro' },
  { id: 'n-ban', titulo: 'Contas bancárias e extrato', icone: Landmark, grupo: 'Ir para', ir: '/financeiro/contas', modulo: 'financeiro' },
  { id: 'n-dre', titulo: 'DRE', icone: TrendingUp, grupo: 'Ir para', ir: '/dre', atalho: 'g d', modulo: 'dre' },
  { id: 'n-cprod', titulo: 'Custos da produção (lançar material, tinta, perfil…)', icone: Coins, grupo: 'Ir para', ir: '/producao/custos', atalho: 'g u', modulo: 'custos' },
  { id: 'n-lix', titulo: 'Pedidos e orçamentos excluídos (restaurar)', icone: Building, grupo: 'Ir para', ir: '/pedidos/excluidos', modulo: 'pedidos' },
  { id: 'n-fun', titulo: 'Funcionários (salários, adiantamentos)', icone: Users, grupo: 'Ir para', ir: '/funcionarios', modulo: 'financeiro' },
  { id: 'n-fol', titulo: 'Importar recibos da folha (PDF do contador)', icone: Users, grupo: 'Ir para', ir: '/funcionarios/importar', modulo: 'financeiro' },
  { id: 'n-rp', titulo: 'Relatório por pessoa (cliente, fornecedor, funcionário)', icone: FileText, grupo: 'Ir para', ir: '/financeiro/relatorio-pessoa', modulo: 'financeiro' },
  { id: 'n-ven', titulo: 'Vendas e metas', icone: Target, grupo: 'Ir para', ir: '/vendas', atalho: 'g v', modulo: 'pedidos' },
  { id: 'n-com', titulo: 'Comissões de vendedores', icone: BadgePercent, grupo: 'Ir para', ir: '/financeiro/comissoes', modulo: 'financeiro' },
  { id: 'n-ext', titulo: 'Conciliação bancária (importar extrato OFX) — no extrato da conta', icone: FileUp, grupo: 'Ir para', ir: '/financeiro/contas', modulo: 'financeiro' },
  { id: 'n-cus', titulo: 'Custo por pedido', icone: ChartColumn, grupo: 'Ir para', ir: '/custos', modulo: 'custos' },
  { id: 'n-cfg', titulo: 'Configurações', icone: Settings, grupo: 'Ir para', ir: '/configuracoes', atalho: 'g s' },
  { id: 'a-orc', titulo: 'Novo orçamento', icone: Plus, grupo: 'Criar', ir: '/orcamentos?novo=1', atalho: 'n o', modulo: 'pedidos' },
  { id: 'a-cli', titulo: 'Novo cliente', icone: Plus, grupo: 'Criar', ir: '/cadastros/clientes?novo=1', atalho: 'n c', modulo: 'cadastros' },
  { id: 'a-usu', titulo: 'Novo usuário (dar acesso a alguém)', icone: Plus, grupo: 'Criar', ir: '/configuracoes/usuarios?novo=1', atalho: 'n u', modulo: 'usuarios' },
  { id: 'n-rel', titulo: 'Relatório de contas (imprimir / PDF)', icone: FileText, grupo: 'Ir para', ir: '/financeiro/relatorio', modulo: 'financeiro' },
  { id: 'n-lan', titulo: 'Lançamentos (a pagar e a receber)', icone: ArrowUpRight, grupo: 'Ir para', ir: '/financeiro/lancamentos', atalho: 'g l', modulo: 'financeiro' },
  { id: 'a-vale', titulo: 'Novo vale de funcionário', icone: Plus, grupo: 'Criar', ir: '/financeiro/lancamentos?novo=vale', atalho: 'n v', modulo: 'financeiro' },
  { id: 'a-des', titulo: 'Nova despesa (conta a pagar)', icone: Plus, grupo: 'Criar', ir: '/financeiro/pagar?novo=1', atalho: 'n d', modulo: 'financeiro' },
  { id: 'a-rec', titulo: 'Nova receita (conta a receber)', icone: Plus, grupo: 'Criar', ir: '/financeiro/receber?novo=1', modulo: 'financeiro' },
  { id: 'a-mat', titulo: 'Novo material', icone: Plus, grupo: 'Criar', ir: '/cadastros/materiais?novo=1', modulo: 'cadastros' },
];

const ICONE_TIPO: Record<string, { icone: Icone; rotulo: string; rota: (id: number) => string }> = {
  cliente: { icone: Users, rotulo: 'Clientes', rota: (id) => `/cadastros/clientes?abrir=${id}` },
  fornecedor: { icone: Truck, rotulo: 'Fornecedores', rota: (id) => `/cadastros/fornecedores?abrir=${id}` },
  material: { icone: Box, rotulo: 'Materiais', rota: (id) => `/cadastros/materiais?abrir=${id}` },
  tipologia: { icone: AppWindow, rotulo: 'Tipologias', rota: (id) => `/cadastros/tipologias/${id}` },
  orcamento: { icone: FileText, rotulo: 'Orçamentos', rota: (id) => `/orcamentos/${id}` },
  pedido: { icone: Building, rotulo: 'Pedidos', rota: (id) => `/pedidos/${id}` },
  lancamento: { icone: Receipt, rotulo: 'Financeiro', rota: (id) => `/financeiro/lancamento/${id}` },
};

const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function Paleta({ aoFechar }: { aoFechar: () => void }) {
  const navegar = useNavigate();
  const eu = useEu();
  const [q, setQ] = useState('');
  const [resultados, setResultados] = useState<{ tipo: string; id: number; titulo: string; detalhe: string | null }[]>([]);
  const [ativo, setAtivo] = useState(0);
  const lista = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (q.trim().length < 2) return setResultados([]);
    const t = setTimeout(() => api.get<typeof resultados>(`/busca?q=${encodeURIComponent(q.trim())}`).then(setResultados).catch(() => {}), 180);
    return () => clearTimeout(t);
  }, [q]);

  const itens = useMemo(() => {
    const nq = normalizar(q.trim());
    const comandos = NAVEGACAO.filter((c) => (!c.modulo || eu.permissoes[c.modulo]) && (!nq || normalizar(c.titulo).includes(nq)));
    const achados = resultados.map((r) => {
      const t = ICONE_TIPO[r.tipo];
      return { id: `${r.tipo}${r.id}`, titulo: r.titulo, detalhe: r.detalhe ?? undefined, icone: t.icone, grupo: t.rotulo, ir: t.rota(r.id) };
    });
    return [...achados, ...comandos.slice(0, nq ? 8 : 30)];
  }, [q, resultados, eu]);

  useEffect(() => setAtivo(0), [itens.length]);
  useEffect(() => {
    lista.current?.querySelector('.paleta-item.ativo')?.scrollIntoView({ block: 'nearest' });
  }, [ativo]);

  const escolher = (i: number) => {
    const it = itens[i];
    if (!it) return;
    aoFechar();
    navegar(it.ir);
  };

  let grupoAtual = '';
  return (
    <div className="paleta-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div className="paleta" role="dialog" aria-modal="true" aria-label="Pesquisar">
        <div className="paleta-busca">
          <Search size={18} />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar cliente, orçamento, pedido, material… ou digite um comando"
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setAtivo((a) => Math.min(a + 1, itens.length - 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setAtivo((a) => Math.max(a - 1, 0)); }
              if (e.key === 'Enter') { e.preventDefault(); escolher(ativo); }
              if (e.key === 'Escape') aoFechar();
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="paleta-lista" ref={lista}>
          {itens.length === 0 && <div className="paleta-vazio">Nada encontrado para “{q}”.</div>}
          {itens.map((it, i) => {
            const cab = it.grupo !== grupoAtual ? ((grupoAtual = it.grupo), <div key={'g' + it.grupo} className="paleta-grupo">{it.grupo}</div>) : null;
            const Ic = it.icone;
            return [
              cab,
              <button key={it.id} className={`paleta-item ${i === ativo ? 'ativo' : ''}`} onMouseEnter={() => setAtivo(i)} onClick={() => escolher(i)}>
                <Ic size={16} />
                <span>{it.titulo}</span>
                {'atalho' in it && it.atalho ? <small>{(it.atalho as string).split(' ').map((k) => <kbd key={k}>{k}</kbd>)}</small> : it.detalhe && <small>{it.detalhe}</small>}
              </button>,
            ];
          })}
        </div>
        <div className="paleta-rodape">
          <span><kbd>↑</kbd> <kbd>↓</kbd> navegar</span>
          <span><kbd><CornerDownLeft size={10} /></kbd> abrir</span>
          <span><kbd>?</kbd> todos os atalhos</span>
        </div>
      </div>
    </div>
  );
}

/** Atalhos globais: Ctrl/Cmd+K, "/", "?" e sequências "g + letra" / "n + letra". */
export function useAtalhos(abrirPaleta: () => void, abrirAjuda: () => void) {
  const navegar = useNavigate();
  const eu = useEu();
  useEffect(() => {
    let prefixo: string | null = null;
    let timer: ReturnType<typeof setTimeout>;
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        abrirPaleta();
        return;
      }
      const alvo = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || alvo.closest('input, textarea, select, [contenteditable]') || document.querySelector('.modal-fundo, .painel-fundo, .paleta-fundo')) return;
      if (e.key === '/') {
        const busca = document.querySelector<HTMLInputElement>('.conteudo input[type="search"]');
        if (busca) { e.preventDefault(); busca.focus(); }
        return;
      }
      if (e.key === '?') { e.preventDefault(); abrirAjuda(); return; }
      const k = e.key.toLowerCase();
      if (prefixo) {
        const cmd = NAVEGACAO.find((c) => c.atalho === `${prefixo} ${k}` && (!c.modulo || eu.permissoes[c.modulo]));
        prefixo = null;
        if (cmd) { e.preventDefault(); navegar(cmd.ir); }
        return;
      }
      if (k === 'g' || k === 'n') {
        prefixo = k;
        clearTimeout(timer);
        timer = setTimeout(() => (prefixo = null), 1200);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [abrirPaleta, abrirAjuda, navegar, eu]);
}

export function AjudaAtalhos({ aoFechar }: { aoFechar: () => void }) {
  const eu = useEu();
  const cmds = NAVEGACAO.filter((c) => c.atalho && (!c.modulo || eu.permissoes[c.modulo]));
  const tecla = (a: string) => a.split(' ').map((k) => <kbd key={k}>{k.toUpperCase()}</kbd>);
  return (
    <Modal titulo="Atalhos de teclado" aoFechar={aoFechar}>
      <div className="atalhos-lista">
        <h3>Geral</h3>
        <span>Pesquisar e comandos</span><span><kbd>Ctrl</kbd> <kbd>K</kbd></span>
        <span>Buscar na lista da página</span><span><kbd>/</kbd></span>
        <span>Ver esta ajuda</span><span><kbd>?</kbd></span>
        <span>Fechar janela</span><span><kbd>Esc</kbd></span>
        <h3>Ir para (pressione G e depois a letra)</h3>
        {cmds.filter((c) => c.atalho!.startsWith('g')).map((c) => [<span key={c.id}>{c.titulo}</span>, <span key={c.id + 'k'}>{tecla(c.atalho!)}</span>])}
        <h3>Criar (pressione N e depois a letra)</h3>
        {cmds.filter((c) => c.atalho!.startsWith('n')).map((c) => [<span key={c.id}>{c.titulo}</span>, <span key={c.id + 'k'}>{tecla(c.atalho!)}</span>])}
      </div>
      <p className="suave pequeno" style={{ marginTop: '1rem' }}><Keyboard size={13} style={{ verticalAlign: -2 }} /> Os atalhos não funcionam enquanto você digita num campo.</p>
    </Modal>
  );
}
