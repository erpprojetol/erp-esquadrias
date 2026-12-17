import { useEffect, type ReactElement } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Sparkles, X } from 'lucide-react';
import { api } from '../api';
import { useEu } from '../App';

/** Data das novidades atuais. Trocar a data faz o aviso aparecer de novo para todos. */
export const VERSAO_NOVIDADES = '2026-12-17';

const G = '#2b2420'; // grafite
const B = '#9a6f47'; // bronze
const C = '#f5efe8'; // creme
const A = '#e9dfd3'; // areia
const V = '#16a34a'; // verde

// ---------- Ilustrações (SVG simples, nas cores da marca) ----------

const IlWhatsapp = () => (
  <svg viewBox="0 0 240 140" aria-hidden="true">
    <rect x="0" y="0" width="240" height="140" rx="14" fill={C} />
    <rect x="28" y="14" width="74" height="122" rx="12" fill={G} />
    <rect x="33" y="24" width="64" height="104" rx="7" fill="#fff" />
    <rect x="39" y="32" width="44" height="14" rx="7" fill="#dcfce7" />
    <rect x="44" y="37" width="30" height="4" rx="2" fill={V} />
    <rect x="39" y="52" width="52" height="34" rx="6" fill={C} stroke={A} />
    <rect x="44" y="58" width="26" height="4" rx="2" fill={G} />
    <rect x="44" y="66" width="40" height="3" rx="1.5" fill="#a8a29e" />
    <rect x="44" y="72" width="34" height="3" rx="1.5" fill="#a8a29e" />
    <rect x="44" y="78" width="20" height="3" rx="1.5" fill={B} />
    <rect x="39" y="94" width="52" height="14" rx="7" fill={V} />
    <path d="M57 101l3 3 6-6" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M112 70h34" stroke={B} strokeWidth="2.5" strokeDasharray="5 4" />
    <path d="M142 64l8 6-8 6" fill="none" stroke={B} strokeWidth="2.5" strokeLinecap="round" />
    <rect x="156" y="36" width="66" height="70" rx="8" fill="#fff" stroke={A} strokeWidth="2" />
    <rect x="166" y="46" width="30" height="5" rx="2.5" fill={G} />
    <rect x="166" y="57" width="46" height="3" rx="1.5" fill="#d6d3d1" />
    <rect x="166" y="64" width="46" height="3" rx="1.5" fill="#d6d3d1" />
    <rect x="166" y="71" width="38" height="3" rx="1.5" fill="#d6d3d1" />
    <circle cx="212" cy="100" r="16" fill={V} />
    <path d="M204 100l6 6 10-11" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const IlComissoes = () => (
  <svg viewBox="0 0 240 140" aria-hidden="true">
    <rect x="0" y="0" width="240" height="140" rx="14" fill={C} />
    <circle cx="66" cy="52" r="20" fill={A} />
    <circle cx="66" cy="46" r="8" fill={B} />
    <path d="M52 64c3-8 25-8 28 0" fill={B} />
    <rect x="34" y="82" width="64" height="12" rx="6" fill="#fff" stroke={A} />
    <rect x="40" y="86" width="34" height="4" rx="2" fill={G} />
    {[0, 1, 2, 3].map((i) => (
      <g key={i}>
        <ellipse cx="150" cy={112 - i * 12} rx="30" ry="9" fill={i % 2 ? '#d6b48a' : '#c9a273'} />
        <ellipse cx="150" cy={108 - i * 12} rx="30" ry="9" fill={i % 2 ? '#e7c9a3' : '#dcb98d'} />
      </g>
    ))}
    <circle cx="196" cy="44" r="22" fill={G} />
    <text x="196" y="52" textAnchor="middle" fontSize="22" fontWeight="800" fill="#fff" fontFamily="Inter, sans-serif">%</text>
    <path d="M104 88c14-10 22-12 34-12" stroke={B} strokeWidth="2.5" fill="none" strokeDasharray="5 4" />
  </svg>
);

const IlConciliacao = () => (
  <svg viewBox="0 0 240 140" aria-hidden="true">
    <rect x="0" y="0" width="240" height="140" rx="14" fill={C} />
    <path d="M30 50l36-20 36 20z" fill={G} />
    <rect x="34" y="52" width="64" height="6" fill={G} />
    {[40, 56, 72, 88].map((x) => <rect key={x} x={x} y="60" width="6" height="34" fill={B} />)}
    <rect x="30" y="96" width="72" height="8" rx="2" fill={G} />
    <rect x="114" y="28" width="46" height="60" rx="5" fill="#fff" stroke={A} strokeWidth="2" />
    <text x="137" y="50" textAnchor="middle" fontSize="11" fontWeight="800" fill={B} fontFamily="Inter, sans-serif">OFX</text>
    <rect x="122" y="58" width="30" height="3" rx="1.5" fill="#d6d3d1" />
    <rect x="122" y="65" width="30" height="3" rx="1.5" fill="#d6d3d1" />
    <rect x="122" y="72" width="22" height="3" rx="1.5" fill="#d6d3d1" />
    <path d="M166 58h10" stroke={B} strokeWidth="2.5" />
    <path d="M172 53l6 5-6 5" fill="none" stroke={B} strokeWidth="2.5" strokeLinecap="round" />
    {[0, 1, 2].map((i) => (
      <g key={i}>
        <rect x="184" y={34 + i * 24} width="44" height="18" rx="5" fill="#fff" stroke={A} />
        <circle cx="194" cy={43 + i * 24} r="6" fill={V} />
        <path d={`M191 ${43 + i * 24}l2 2 4-4`} stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <rect x="204" y={41 + i * 24} width="18" height="4" rx="2" fill="#a8a29e" />
      </g>
    ))}
  </svg>
);

const IlVendas = () => (
  <svg viewBox="0 0 240 140" aria-hidden="true">
    <rect x="0" y="0" width="240" height="140" rx="14" fill={C} />
    <line x1="24" y1="116" x2="216" y2="116" stroke={A} strokeWidth="2" />
    {[38, 52, 66, 48, 78, 92].map((h, i) => (
      <rect key={i} x={34 + i * 30} y={116 - h} width="18" height={h} rx="4" fill={i === 5 ? V : i === 4 ? G : '#c7bfb6'} />
    ))}
    <line x1="24" y1="34" x2="216" y2="34" stroke="#c2410c" strokeWidth="2.5" strokeDasharray="7 5" />
    <path d="M196 12v24" stroke={G} strokeWidth="2.5" />
    <path d="M197 12h22l-6 6 6 6h-22z" fill="#c2410c" />
  </svg>
);

const IlExcluir = () => (
  <svg viewBox="0 0 240 140" aria-hidden="true">
    <rect x="0" y="0" width="240" height="140" rx="14" fill={C} />
    <rect x="34" y="26" width="96" height="88" rx="10" fill="#fff" stroke={A} strokeWidth="2" />
    <path d="M58 50h48M58 50l4 52h40l4-52" fill="#fee2e2" stroke="#dc2626" strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M52 50h60M74 44h16" stroke="#dc2626" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M76 62v30M88 62v30" stroke="#dc2626" strokeWidth="2" strokeLinecap="round" />
    <path d="M178 30l38 66h-76z" fill="#fef3c7" stroke="#d97706" strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M178 54v20" stroke="#b45309" strokeWidth="3.5" strokeLinecap="round" />
    <circle cx="178" cy="84" r="2.5" fill="#b45309" />
    <rect x="148" y="104" width="60" height="14" rx="7" fill={G} />
    <rect x="160" y="109" width="36" height="4" rx="2" fill="#fff" />
  </svg>
);

const IlCelular = () => (
  <svg viewBox="0 0 240 140" aria-hidden="true">
    <rect x="0" y="0" width="240" height="140" rx="14" fill={C} />
    <rect x="22" y="22" width="120" height="84" rx="6" fill={G} />
    <rect x="27" y="27" width="110" height="74" rx="3" fill="#fff" />
    <rect x="27" y="27" width="26" height="74" fill="#efe9e2" />
    <rect x="58" y="34" width="40" height="5" rx="2.5" fill={G} />
    <rect x="58" y="45" width="34" height="20" rx="3" fill={A} />
    <rect x="96" y="45" width="34" height="20" rx="3" fill={A} />
    <rect x="58" y="70" width="72" height="24" rx="3" fill={C} />
    <rect x="12" y="106" width="140" height="6" rx="3" fill="#a8a29e" />
    <rect x="160" y="30" width="58" height="100" rx="11" fill={G} />
    <rect x="165" y="38" width="48" height="84" rx="6" fill="#fff" />
    <rect x="170" y="44" width="10" height="2.5" rx="1" fill={G} />
    <rect x="170" y="48" width="10" height="2.5" rx="1" fill={G} />
    <rect x="182" y="44" width="22" height="5" rx="2.5" fill={B} />
    <rect x="170" y="56" width="38" height="16" rx="3" fill={A} />
    <rect x="170" y="76" width="38" height="16" rx="3" fill={A} />
    <rect x="170" y="96" width="38" height="16" rx="3" fill={G} />
  </svg>
);

interface Novidade {
  titulo: string;
  texto: string;
  ilustracao: () => ReactElement;
  ir: string;
  acao: string;
  modulo?: string;
  admin?: boolean;
}

const NOVIDADES: Novidade[] = [
  {
    titulo: 'Proposta aprovada pelo WhatsApp',
    texto: 'Envie um link e o cliente aprova pelo celular. Pedido e parcelas são gerados sozinhos.',
    ilustracao: IlWhatsapp, ir: '/orcamentos', acao: 'Ver orçamentos', modulo: 'pedidos',
  },
  {
    titulo: 'Vendas e metas',
    texto: 'Vendido × meta do mês, conversão de orçamentos e ranking por vendedor, cliente e material.',
    ilustracao: IlVendas, ir: '/vendas', acao: 'Abrir vendas', modulo: 'pedidos',
  },
  {
    titulo: 'Comissões de vendedores',
    texto: 'Calculadas sobre o que foi recebido e lançadas no contas a pagar com um clique.',
    ilustracao: IlComissoes, ir: '/financeiro/comissoes', acao: 'Ver comissões', modulo: 'financeiro',
  },
  {
    titulo: 'Conciliação com o extrato do banco',
    texto: 'Importe o arquivo OFX e o sistema sugere o que já foi pago, recebido ou falta lançar.',
    ilustracao: IlConciliacao, ir: '/financeiro/conciliacao', acao: 'Importar extrato', modulo: 'financeiro',
  },
  {
    titulo: 'Excluir pedidos e orçamentos',
    texto: 'Com aviso do que vai junto, como as contas a receber, antes de apagar.',
    ilustracao: IlExcluir, ir: '/pedidos', acao: 'Ver pedidos', modulo: 'pedidos',
  },
  {
    titulo: 'Melhor no celular',
    texto: 'Menu recolhível e telas que cabem na largura do celular, sem arrastar para o lado.',
    ilustracao: IlCelular, ir: '/', acao: 'Começar',
  },
];

/** Aviso ilustrado das novidades, mostrado uma vez para cada usuário. */
export function Novidades({ aoFechar }: { aoFechar: () => void }) {
  const eu = useEu();
  const ir = useNavigate();
  const itens = NOVIDADES.filter((n) => (!n.modulo || eu.permissoes[n.modulo]) && (!n.admin || eu.usuario.perfil === 'admin'));

  const fechar = (destino?: string) => {
    api.post('/eu/novidades', { versao: VERSAO_NOVIDADES }).catch(() => {});
    aoFechar();
    if (destino) ir(destino);
  };
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && fechar();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="modal-fundo tutorial-fundo" onClick={(e) => e.target === e.currentTarget && fechar()}>
      <div className="novidades" role="dialog" aria-modal="true" aria-label="Novidades do sistema">
        <header className="novidades-topo">
          <button className="fechar" onClick={() => fechar()} aria-label="Fechar"><X size={18} /></button>
          <span className="novidades-selo"><Sparkles size={14} /> Novidades de dezembro</span>
          <h2>O Projetol ERP ficou ainda mais completo</h2>
          <p>Veja o que chegou nesta atualização, {eu.usuario.nome.split(' ')[0]}.</p>
        </header>
        <div className="novidades-grade">
          {itens.map((n) => (
            <article key={n.titulo} className="novidade">
              <div className="novidade-arte"><n.ilustracao /></div>
              <h3>{n.titulo}</h3>
              <p>{n.texto}</p>
              <button className="link-acao" onClick={() => fechar(n.ir)}>{n.acao} <ArrowRight size={14} /></button>
            </article>
          ))}
        </div>
        <footer className="novidades-rodape">
          <span className="suave pequeno">Você pode rever este aviso no menu do seu usuário.</span>
          <button onClick={() => fechar()}>Entendi, vamos lá</button>
        </footer>
      </div>
    </div>
  );
}
