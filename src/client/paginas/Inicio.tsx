import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, CalendarClock, Columns3, FileText, Plus, Receipt, TriangleExclamationPoint, Users, Wallet } from 'lucide-react';
import { api } from '../api';
import { useEu } from '../App';
import { dinheiro } from '../formato';
import { dataBR, ROTULO_ETAPA } from '../componentes/Modal';

interface Pedido { id: number; numero: string; status: string; cliente_nome: string; obra_nome: string | null; previsao_entrega: string | null; valor_total_centavos: number }
interface Orc { id: number; numero: string; status: string; cliente_nome: string; validade: string | null; total_centavos: number }

function saudacao() {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

export function Inicio() {
  const eu = useEu();
  const p = eu.permissoes;
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null);
  const [orcs, setOrcs] = useState<Orc[] | null>(null);
  const [fin, setFin] = useState<any>(null);
  const hoje = new Date().toLocaleDateString('en-CA');

  useEffect(() => {
    if (p.pedidos) {
      api.get<Pedido[]>('/pedidos?status=abertos').then(setPedidos).catch(() => setPedidos([]));
      api.get<Orc[]>('/orcamentos?status=enviado').then(setOrcs).catch(() => setOrcs([]));
    }
    if (p.financeiro) api.get('/financeiro/resumo').then(setFin).catch(() => {});
  }, [p.pedidos, p.financeiro]);

  const atrasados = pedidos?.filter((x) => x.previsao_entrega && x.previsao_entrega < hoje) ?? [];
  const proximas = [...(pedidos ?? [])].filter((x) => x.previsao_entrega).sort((a, b) => a.previsao_entrega!.localeCompare(b.previsao_entrega!)).slice(0, 6);
  const saldo = fin?.contas?.reduce((s: number, c: any) => s + c.saldo_centavos, 0) ?? 0;
  const mac = /Mac/.test(navigator.platform);

  const acoes = [
    p.pedidos === 'escrita' && { to: '/orcamentos?novo=1', icone: FileText, rotulo: 'Novo orçamento', atalho: ['N', 'O'] },
    p.cadastros === 'escrita' && { to: '/cadastros/clientes?novo=1', icone: Users, rotulo: 'Novo cliente', atalho: ['N', 'C'] },
    p.financeiro === 'escrita' && { to: '/financeiro/pagar?novo=1', icone: Receipt, rotulo: 'Lançar despesa', atalho: ['N', 'D'] },
    p.pedidos && { to: '/pedidos', icone: Columns3, rotulo: 'Ver produção', atalho: ['G', 'P'] },
  ].filter(Boolean) as { to: string; icone: typeof Plus; rotulo: string; atalho: string[] }[];

  return (
    <>
      <div className="saudacao">
        <h1>{saudacao()}, {eu.usuario.nome.split(' ')[0]}</h1>
        <p>
          {new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })} <span className="so-computador"> · Dica: <kbd>{mac ? '⌘' : 'Ctrl'}</kbd> <kbd>K</kbd> pesquisa qualquer coisa e <kbd>?</kbd> mostra os atalhos.</span>
        </p>
      </div>

      <div className="acoes-rapidas">
        {acoes.map((a) => (
          <Link key={a.to} to={a.to} className="acao-rapida">
            <span className="ic"><a.icone size={16} /></span>
            {a.rotulo}
            <span style={{ marginLeft: 'auto' }}>{a.atalho.map((k) => <kbd key={k}>{k}</kbd>)}</span>
          </Link>
        ))}
      </div>

      <div className="grade-kpi">
        {p.pedidos && (
          <Link to="/pedidos" className="cartao kpi">
            <span><Columns3 size={15} /> Pedidos em andamento</span>
            <strong>{pedidos?.length ?? '—'}</strong>
            <small className={atrasados.length ? 'texto-erro' : ''}>{atrasados.length ? `${atrasados.length} com entrega atrasada` : 'Nenhum atrasado'}</small>
          </Link>
        )}
        {p.pedidos && (
          <Link to="/orcamentos" className="cartao kpi">
            <span><FileText size={15} /> Orçamentos aguardando resposta</span>
            <strong>{orcs?.length ?? '—'}</strong>
            <small>{dinheiro(orcs?.reduce((s, o) => s + o.total_centavos, 0) ?? 0)} em negociação</small>
          </Link>
        )}
        {p.financeiro && fin && (
          <Link to="/financeiro" className="cartao kpi destaque">
            <span><Wallet size={15} /> Saldo em contas</span>
            <strong>{dinheiro(saldo)}</strong>
            <small>A receber hoje {dinheiro(fin.receber?.hoje ?? 0)} · a pagar hoje {dinheiro(fin.pagar?.hoje ?? 0)}</small>
          </Link>
        )}
      </div>

      <div className="duas-colunas-iguais">
        {p.pedidos && (
          <section className="cartao">
            <div className="cartao-titulo">
              <h2 className="icone-texto"><CalendarClock size={17} /> Próximas entregas</h2>
              <Link to="/pedidos" className="suave pequeno">Ver produção →</Link>
            </div>
            {proximas.length === 0 ? (
              <p className="vazio">Nenhuma entrega prevista.</p>
            ) : (
              <ul className="lista-simples">
                {proximas.map((x) => (
                  <li key={x.id}>
                    <Link to={`/pedidos/${x.id}`}>
                      <strong>{x.cliente_nome}</strong>
                      <small className="linha2">Pedido {x.numero}{x.obra_nome && ` · ${x.obra_nome}`} · {ROTULO_ETAPA[x.status]}</small>
                    </Link>
                    <span className={x.previsao_entrega! < hoje ? 'texto-erro' : ''} style={{ whiteSpace: 'nowrap' }}>
                      {x.previsao_entrega! < hoje && <TriangleExclamationPoint size={13} style={{ verticalAlign: -2 }} />} {dataBR(x.previsao_entrega)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {p.financeiro && fin && (
          <section className="cartao">
            <div className="cartao-titulo"><h2>Contas</h2><Link to="/financeiro" className="suave pequeno">Visão geral →</Link></div>
            <ul className="lista-simples">
              <li>
                <Link to="/financeiro/receber"><strong className="icone-texto"><ArrowDownLeft size={15} /> A receber vencido</strong></Link>
                <span className={fin.receber?.vencido ? 'texto-erro' : ''}>{dinheiro(fin.receber?.vencido ?? 0)}</span>
              </li>
              <li>
                <Link to="/financeiro/receber"><strong className="icone-texto"><ArrowDownLeft size={15} /> A receber em 7 dias</strong></Link>
                <span>{dinheiro((fin.receber?.hoje ?? 0) + (fin.receber?.prox7 ?? 0))}</span>
              </li>
              <li>
                <Link to="/financeiro/pagar"><strong className="icone-texto"><ArrowUpRight size={15} /> A pagar vencido</strong></Link>
                <span className={fin.pagar?.vencido ? 'texto-erro' : ''}>{dinheiro(fin.pagar?.vencido ?? 0)}</span>
              </li>
              <li>
                <Link to="/financeiro/pagar"><strong className="icone-texto"><ArrowUpRight size={15} /> A pagar em 7 dias</strong></Link>
                <span>{dinheiro((fin.pagar?.hoje ?? 0) + (fin.pagar?.prox7 ?? 0))}</span>
              </li>
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
