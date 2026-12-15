import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';
import { dinheiro } from '../../formato';
import { dataBR } from '../../componentes/Modal';

interface Resumo {
  hoje: string;
  contas: { id: number; nome: string; tipo: string; saldo_centavos: number }[];
  receber: Totais;
  pagar: Totais;
}
interface Totais { vencido?: number; qtd_vencido?: number; hoje?: number; prox7?: number; prox30?: number; sem_data?: number; aberto?: number }
interface Periodo { periodo: string; entradas: number; saidas: number; entradas_previstas: number; saidas_previstas: number; saldo: number }
interface Fluxo { de: string; ate: string; hoje: string; saldo_inicial: number; periodos: Periodo[] }

const rotuloPeriodo = (p: string, agrupar: string) => {
  if (agrupar === 'mes') {
    const [a, m] = p.split('-');
    return new Date(Number(a), Number(m) - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' });
  }
  return dataBR(p).slice(0, 5);
};

export function PainelFinanceiro() {
  const [r, setR] = useState<Resumo | null>(null);
  const [agrupar, setAgrupar] = useState<'dia' | 'semana' | 'mes'>('semana');
  const [fluxo, setFluxo] = useState<Fluxo | null>(null);

  useEffect(() => {
    api.get<Resumo>('/financeiro/resumo').then(setR);
  }, []);
  useEffect(() => {
    const hoje = new Date();
    const iso = (d: Date) => d.toLocaleDateString('en-CA');
    const dias = agrupar === 'dia' ? [7, 30] : agrupar === 'semana' ? [28, 84] : [90, 365];
    const de = new Date(hoje.getTime() - dias[0] * 86_400_000);
    const ate = new Date(hoje.getTime() + dias[1] * 86_400_000);
    api.get<Fluxo>(`/financeiro/fluxo?agrupar=${agrupar}&de=${iso(de)}&ate=${iso(ate)}`).then(setFluxo);
  }, [agrupar]);

  if (!r) return <div className="cartao vazio">Carregando…</div>;
  const saldoTotal = r.contas.reduce((s, c) => s + c.saldo_centavos, 0);

  return (
    <>
      <h1>Financeiro</h1>
      <p className="sub">Saldo, contas que vencem e a projeção do caixa.</p>

      <div className="grade-kpi">
        <div className="cartao kpi destaque">
          <span>Saldo em contas</span>
          <strong>{dinheiro(saldoTotal)}</strong>
          <small>{r.contas.map((c) => `${c.nome}: ${dinheiro(c.saldo_centavos)}`).join(' · ')}</small>
        </div>
        <Bloco titulo="A receber" t={r.receber} link="/financeiro/receber" cor="entrada" />
        <Bloco titulo="A pagar" t={r.pagar} link="/financeiro/pagar" cor="saida" />
      </div>

      <section className="cartao">
        <div className="cartao-titulo">
          <h2>Fluxo de caixa</h2>
          <div className="abas">
            {(['dia', 'semana', 'mes'] as const).map((a) => (
              <button key={a} className={agrupar === a ? 'ativa' : ''} onClick={() => setAgrupar(a)}>{a === 'dia' ? 'Diário' : a === 'semana' ? 'Semanal' : 'Mensal'}</button>
            ))}
          </div>
        </div>
        {fluxo && <GraficoFluxo f={fluxo} agrupar={agrupar} />}
        {fluxo && <TabelaFluxo f={fluxo} agrupar={agrupar} />}
      </section>
    </>
  );
}

function Bloco({ titulo, t, link, cor }: { titulo: string; t: Totais; link: string; cor: string }) {
  return (
    <Link to={link} className={`cartao kpi ${cor}`}>
      <span>{titulo}</span>
      <strong>{dinheiro(t.aberto ?? 0)}</strong>
      <dl>
        <div className={t.vencido ? 'texto-erro' : ''}><dt>Vencido{t.qtd_vencido ? ` (${t.qtd_vencido})` : ''}</dt><dd>{dinheiro(t.vencido ?? 0)}</dd></div>
        <div><dt>Hoje</dt><dd>{dinheiro(t.hoje ?? 0)}</dd></div>
        <div><dt>Próx. 7 dias</dt><dd>{dinheiro(t.prox7 ?? 0)}</dd></div>
        <div><dt>Próx. 30 dias</dt><dd>{dinheiro(t.prox30 ?? 0)}</dd></div>
        {!!t.sem_data && <div><dt>Aguardando etapa</dt><dd>{dinheiro(t.sem_data)}</dd></div>}
      </dl>
    </Link>
  );
}

function GraficoFluxo({ f, agrupar }: { f: Fluxo; agrupar: string }) {
  const ps = f.periodos;
  if (!ps.length) return null;
  const L = 900;
  const A = 220;
  const margem = { esq: 8, dir: 8, topo: 12, base: 28 };
  const larg = (L - margem.esq - margem.dir) / ps.length;
  const ent = ps.map((p) => p.entradas + p.entradas_previstas);
  const sai = ps.map((p) => p.saidas + p.saidas_previstas);
  const maxBarra = Math.max(1, ...ent, ...sai);
  const saldos = ps.map((p) => p.saldo);
  const minS = Math.min(0, ...saldos);
  const maxS = Math.max(1, ...saldos);
  const alt = A - margem.topo - margem.base;
  const meio = margem.topo + alt / 2;
  const yBarra = (v: number) => (v / maxBarra) * (alt / 2 - 4);
  const ySaldo = (v: number) => margem.topo + alt - ((v - minS) / (maxS - minS || 1)) * alt;
  const passo = Math.ceil(ps.length / 12);
  const hojeChave = agrupar === 'mes' ? f.hoje.slice(0, 7) : null;
  return (
    <figure className="grafico-fluxo">
      <svg viewBox={`0 0 ${L} ${A}`} role="img" aria-label="Entradas, saídas e saldo projetado por período">
        <line x1={margem.esq} x2={L - margem.dir} y1={meio} y2={meio} className="eixo" />
        {ps.map((p, i) => {
          const x = margem.esq + i * larg;
          const futuro = agrupar === 'mes' ? p.periodo > (hojeChave ?? '') : p.periodo > f.hoje;
          return (
            <g key={p.periodo} className={futuro ? 'futuro' : ''}>
              <rect x={x + larg * 0.15} width={larg * 0.7} y={meio - yBarra(ent[i])} height={yBarra(ent[i])} className="barra-entrada">
                <title>{`${rotuloPeriodo(p.periodo, agrupar)} · entradas ${dinheiro(ent[i])}`}</title>
              </rect>
              <rect x={x + larg * 0.15} width={larg * 0.7} y={meio} height={yBarra(sai[i])} className="barra-saida">
                <title>{`${rotuloPeriodo(p.periodo, agrupar)} · saídas ${dinheiro(sai[i])}`}</title>
              </rect>
              {i % passo === 0 && <text x={x + larg / 2} y={A - 8} textAnchor="middle" className="rotulo">{rotuloPeriodo(p.periodo, agrupar)}</text>}
            </g>
          );
        })}
        <polyline points={ps.map((p, i) => `${margem.esq + i * larg + larg / 2},${ySaldo(p.saldo)}`).join(' ')} className="linha-saldo" />
      </svg>
      <figcaption>
        <span className="leg entrada">Entradas</span>
        <span className="leg saida">Saídas</span>
        <span className="leg saldo">Saldo projetado</span>
        <span className="suave">Barras claras = previsto (títulos em aberto; vencidos contam para hoje).</span>
      </figcaption>
    </figure>
  );
}

function TabelaFluxo({ f, agrupar }: { f: Fluxo; agrupar: string }) {
  const linhas = f.periodos.filter((p) => p.entradas || p.saidas || p.entradas_previstas || p.saidas_previstas);
  if (!linhas.length) return <p className="vazio">Sem movimentos no período.</p>;
  return (
    <details className="detalhe-calculo">
      <summary>Ver tabela ({linhas.length} períodos com movimento)</summary>
      <table className="tabela compacta">
        <thead>
          <tr><th>{agrupar === 'semana' ? 'Semana de' : agrupar === 'mes' ? 'Mês' : 'Dia'}</th><th className="direita">Entradas</th><th className="direita">Saídas</th><th className="direita">A receber</th><th className="direita">A pagar</th><th className="direita">Saldo</th></tr>
        </thead>
        <tbody>
          {linhas.map((p) => (
            <tr key={p.periodo}>
              <td>{agrupar === 'mes' ? rotuloPeriodo(p.periodo, 'mes') : dataBR(p.periodo)}</td>
              <td className="direita">{p.entradas ? dinheiro(p.entradas) : '—'}</td>
              <td className="direita">{p.saidas ? dinheiro(p.saidas) : '—'}</td>
              <td className="direita suave">{p.entradas_previstas ? dinheiro(p.entradas_previstas) : '—'}</td>
              <td className="direita suave">{p.saidas_previstas ? dinheiro(p.saidas_previstas) : '—'}</td>
              <td className={`direita ${p.saldo < 0 ? 'texto-erro' : ''}`}><strong>{dinheiro(p.saldo)}</strong></td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
