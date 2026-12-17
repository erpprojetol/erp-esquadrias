import { useEffect, useState, type ComponentType } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, Check, Coins, Columns3, FileText, Keyboard, PartyPopper, Search, Settings, TrendingUp, UserPlus, Users, Wallet, X,
} from 'lucide-react';
import { api } from '../api';
import { useEu } from '../App';
import { VERSAO_NOVIDADES } from './Novidades';

interface Passo {
  icone: ComponentType<{ size?: number }>;
  cor: string;
  titulo: string;
  texto: string;
  dicas?: string[];
  modulo?: string;
  admin?: boolean;
  acao?: { rotulo: string; ir: string };
}

const PASSOS: Passo[] = [
  {
    icone: PartyPopper, cor: '#9a6f47', titulo: 'Bem-vindo ao Projetol ERP',
    texto: 'Em 1 minuto você conhece o caminho: do orçamento à obra entregue, com o financeiro e o lucro de cada pedido.',
    dicas: ['Use as setas ← → do teclado para avançar.', 'Você pode rever este tutorial no menu do seu usuário, no canto inferior esquerdo.'],
  },
  {
    icone: Search, cor: '#2563eb', titulo: 'Ache tudo pela busca',
    texto: 'Aperte Ctrl + K (ou clique em "Buscar…") para encontrar clientes, orçamentos, pedidos e telas digitando poucas letras.',
    dicas: ['G e depois uma letra leva a uma tela: G O = orçamentos, G P = produção, G F = financeiro.', 'Aperte ? para ver todos os atalhos.'],
  },
  {
    icone: Users, cor: '#0891b2', titulo: 'Cadastros', modulo: 'cadastros',
    texto: 'Clientes e fornecedores ficam numa tela só: no cadastro, você escolhe se é cliente ou fornecedor. O CEP preenche o endereço sozinho.',
    dicas: ['Em Materiais ficam perfis, vidros e ferragens com o custo.', 'Em Tipologias você monta cada modelo de janela ou porta com fórmulas, e o custo sai calculado pela medida.'],
    acao: { rotulo: 'Abrir clientes e fornecedores', ir: '/cadastros/clientes' },
  },
  {
    icone: FileText, cor: '#7c3aed', titulo: 'Orçamento → pedido', modulo: 'pedidos',
    texto: 'Monte o orçamento com as medidas: o sistema calcula custo e preço. Gere a proposta em PDF e, quando o cliente aprovar, ela vira pedido com as parcelas.',
    dicas: ['Condição de pagamento e prazo são escolhidos numa lista, sem digitação.', 'As parcelas vão direto para o contas a receber.'],
    acao: { rotulo: 'Ver orçamentos', ir: '/orcamentos' },
  },
  {
    icone: Columns3, cor: '#ea580c', titulo: 'Produção no quadro', modulo: 'pedidos',
    texto: 'Cada pedido é um cartão que você arrasta entre as etapas: medição, produção, pronto, instalação e concluído.',
    dicas: ['Ao mudar de etapa, as parcelas que dependem dela ganham vencimento.'],
    acao: { rotulo: 'Abrir a produção', ir: '/pedidos' },
  },
  {
    icone: Coins, cor: '#ca8a04', titulo: 'Custos da produção', modulo: 'custos',
    texto: 'Lance o que cada obra consumiu: metros de perfil, vidro, tinta, parafusos, mão de obra. O sistema compara com o orçado e mostra a margem real.',
    acao: { rotulo: 'Lançar custos', ir: '/producao/custos' },
  },
  {
    icone: Wallet, cor: '#16a34a', titulo: 'Financeiro', modulo: 'financeiro',
    texto: 'Contas a pagar e a receber, baixas, contas bancárias e fluxo de caixa. Ligue as despesas ao pedido para saber o custo de cada obra.',
    dicas: ['O botão "Relatório / PDF" imprime as contas de qualquer período.'],
    acao: { rotulo: 'Ver o financeiro', ir: '/financeiro' },
  },
  {
    icone: TrendingUp, cor: '#0f766e', titulo: 'Resultados', modulo: 'dre',
    texto: 'A DRE mostra receitas, custos, despesas e lucro do mês. Em "Custo por pedido" você vê quais obras deram mais (ou menos) margem.',
    acao: { rotulo: 'Abrir a DRE', ir: '/dre' },
  },
  {
    icone: UserPlus, cor: '#be123c', titulo: 'Chame sua equipe', admin: true,
    texto: 'Crie um usuário para cada pessoa, com o perfil certo: Financeiro, Comercial ou Produção. Cada um entra com o próprio e-mail e senha.',
    dicas: ['Tudo que é alterado fica registrado na auditoria, com nome e horário.'],
    acao: { rotulo: 'Criar usuário', ir: '/configuracoes/usuarios?novo=1' },
  },
  {
    icone: Settings, cor: '#52525b', titulo: 'Configurações', admin: true,
    texto: 'Dados da empresa, margem padrão, condições de pagamento, prazos, plano de contas e usuários ficam em Configurações, no rodapé do menu.',
  },
];

/** Tutorial de boas-vindas: abre sozinho no primeiro acesso de cada usuário. */
export function Tutorial({ aoFechar }: { aoFechar: () => void }) {
  const eu = useEu();
  const ir = useNavigate();
  const passos = [
    ...PASSOS.filter((p) => (!p.modulo || eu.permissoes[p.modulo]) && (!p.admin || eu.usuario.perfil === 'admin')),
    {
      icone: Check, cor: '#18181b', titulo: 'Tudo pronto!',
      texto: 'Comece pelos cadastros ou vá direto ao primeiro orçamento. Se precisar, reveja este tutorial pelo menu do seu usuário.',
      dicas: [],
    } as Passo,
  ];
  const [i, setI] = useState(0);
  const p = passos[i];
  const ultimo = i === passos.length - 1;

  const fechar = (destino?: string) => {
    api.post('/eu/tutorial', {}).catch(() => {});
    // Quem acabou de conhecer o sistema não precisa do aviso de novidades atual.
    api.post('/eu/novidades', { versao: VERSAO_NOVIDADES }).catch(() => {});
    aoFechar();
    if (destino) ir(destino);
  };

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setI((n) => Math.min(n + 1, passos.length - 1));
      if (e.key === 'ArrowLeft') setI((n) => Math.max(n - 1, 0));
      if (e.key === 'Escape') fechar();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passos.length]);

  return (
    <div className="modal-fundo tutorial-fundo">
      <div className="tutorial" role="dialog" aria-modal="true" aria-label="Tutorial">
        <button className="fechar" onClick={() => fechar()} aria-label="Fechar tutorial"><X size={18} /></button>
        <div className="tutorial-arte" style={{ background: `linear-gradient(135deg, ${p.cor}, ${p.cor}cc)` }}>
          <div className="tutorial-icone"><p.icone size={46} /></div>
          <span className="tutorial-passo">{i + 1} de {passos.length}</span>
        </div>
        <div className="tutorial-corpo">
          <h2>{p.titulo}</h2>
          <p>{p.texto}</p>
          {!!p.dicas?.length && (
            <ul>{p.dicas.map((d) => <li key={d}>{d}</li>)}</ul>
          )}
          {p.acao && <button className="link-acao" onClick={() => fechar(p.acao!.ir)}>{p.acao.rotulo} <ArrowRight size={14} /></button>}
        </div>
        <footer>
          <div className="pontos">
            {passos.map((_, k) => <button key={k} className={k === i ? 'ativo' : ''} onClick={() => setI(k)} aria-label={`Passo ${k + 1}`} />)}
          </div>
          <div className="acoes">
            {i === 0 ? <button className="secundario" onClick={() => fechar()}>Pular</button> : <button className="secundario" onClick={() => setI(i - 1)}><ArrowLeft size={15} /> Voltar</button>}
            {ultimo ? (
              <button onClick={() => fechar()}><Check size={15} /> Começar a usar</button>
            ) : (
              <button onClick={() => setI(i + 1)}>{i === 0 ? 'Vamos lá' : 'Próximo'} <ArrowRight size={15} /></button>
            )}
          </div>
        </footer>
        <p className="tutorial-teclas"><Keyboard size={13} /> ← → para navegar · Esc para fechar</p>
      </div>
    </div>
  );
}
