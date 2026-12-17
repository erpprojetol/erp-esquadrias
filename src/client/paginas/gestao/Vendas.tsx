import { useEffect, useState } from 'react';
import { Target } from 'lucide-react';
import { api, ErroApi } from '../../api';
import { centavosParaTexto, dinheiro, lerDinheiro, numero } from '../../formato';
import { Modal } from '../../componentes/Modal';
import { avisar } from '../../componentes/Toast';

interface Linha { nome?: string; material?: string; valor: number; pedidos?: number; pecas?: number; m2?: number }
interface Dados {
  periodo: { de: string; ate: string };
  vendido_centavos: number;
  pedidos: number;
  ticket_medio_centavos: number;
  margem_orcada_percentual: number | null;
  meta_centavos: number;
  recebido_centavos: number;
  orcamentos: { emitidos: number; aprovados: number; recusados: number; conversao_percentual: number | null };
  meses: { mes: number; vendido_centavos: number; pedidos: number; meta_centavos: number }[];
  por_cliente: Linha[];
  por_vendedor: Linha[];
  por_material: Linha[];
  por_tipologia: Linha[];
  pode_editar_metas: boolean;
}

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MATERIAL: Record<string, string> = { aluminio: 'Alumínio', pvc: 'PVC', vidro: 'Vidro temperado', aco: 'Aço', madeira: 'Madeira', outro: 'Outros', avulso: 'Itens avulsos' };

/** Vendas do mês (ou do ano) contra a meta, com os principais recortes. */
export function Vendas() {
  const agora = new Date();
  const [ano, setAno] = useState(agora.getFullYear());
  const [mes, setMes] = useState<number | 0>(agora.getMonth() + 1);
  const [d, setD] = useState<Dados | null>(null);
  const [metas, setMetas] = useState(false);

  const carregar = () => api.get<Dados>(`/vendas?ano=${ano}${mes ? `&mes=${mes}` : ''}`).then(setD);
  useEffect(() => {
    setD(null);
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ano, mes]);

  const pctMeta = d && d.meta_centavos ? Math.round((d.vendido_centavos / d.meta_centavos) * 100) : null;
  const titulo = mes ? `${MESES_LONGOS[mes - 1]} de ${ano}` : `${ano}`;

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>Vendas e metas</h1>
          <p className="sub">Vendido = pedidos gerados no período (sem os cancelados). Recebido = o que entrou no caixa.</p>
        </div>
        <div className="acoes">
          <select value={mes} onChange={(e) => setMes(Number(e.target.value))} aria-label="Mês">
            <option value={0}>Ano todo</option>
            {MESES_LONGOS.map((m, i) => <option key={m} value={i + 1}>{m[0].toUpperCase() + m.slice(1)}</option>)}
          </select>
          <select value={ano} onChange={(e) => setAno(Number(e.target.value))} aria-label="Ano">
            {Array.from({ length: 5 }, (_, i) => agora.getFullYear() - 3 + i).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          {d?.pode_editar_metas && <button className="secundario" onClick={() => setMetas(true)}><Target size={16} /> Definir metas</button>}
        </div>
      </div>

      {!d ? (
        <div className="cartao vazio">Carregando…</div>
      ) : (
        <>
          <div className="grade-kpi">
            <div className="cartao kpi destaque">
              <span>Vendido em {titulo}</span>
              <strong>{dinheiro(d.vendido_centavos)}</strong>
              {d.meta_centavos > 0 ? (
                <>
                  <div className="progresso-meta"><i style={{ width: `${Math.min(pctMeta ?? 0, 100)}%` }} className={pctMeta! >= 100 ? 'batida' : ''} /></div>
                  <small>{pctMeta}% da meta de {dinheiro(d.meta_centavos)}{pctMeta! < 100 && ` · faltam ${dinheiro(d.meta_centavos - d.vendido_centavos)}`}</small>
                </>
              ) : (
                <small>Sem meta definida</small>
              )}
            </div>
            <div className="cartao kpi"><span>Pedidos</span><strong>{d.pedidos}</strong><small>Ticket médio {dinheiro(d.ticket_medio_centavos)}</small></div>
            <div className="cartao kpi">
              <span>Conversão de orçamentos</span>
              <strong>{d.orcamentos.conversao_percentual == null ? '—' : `${numero(d.orcamentos.conversao_percentual)}%`}</strong>
              <small>{d.orcamentos.aprovados} aprovados de {d.orcamentos.emitidos} emitidos{d.orcamentos.recusados ? ` · ${d.orcamentos.recusados} recusados` : ''}</small>
            </div>
            <div className="cartao kpi">
              <span>Recebido no período</span>
              <strong>{dinheiro(d.recebido_centavos)}</strong>
              {d.margem_orcada_percentual != null && <small>Margem orçada das vendas: {numero(d.margem_orcada_percentual)}%</small>}
            </div>
          </div>

          <section className="cartao">
            <div className="cartao-titulo"><h2>Vendas × meta em {ano}</h2></div>
            <GraficoMeses meses={d.meses} destaque={mes || null} aoEscolher={setMes} />
          </section>

          <div className="duas-colunas-iguais">
            <Ranking titulo="Por vendedor" linhas={d.por_vendedor} total={d.vendido_centavos} extra={(l) => `${l.pedidos} ${l.pedidos === 1 ? 'pedido' : 'pedidos'}`} />
            <Ranking titulo="Por material" linhas={d.por_material.map((l) => ({ ...l, nome: MATERIAL[l.material!] ?? l.material }))} extra={(l) => `${numero(l.pecas ?? 0)} peças`} nota="Valor dos itens, antes de desconto, frete e instalação." />
            <Ranking titulo="Maiores clientes" linhas={d.por_cliente} total={d.vendido_centavos} extra={(l) => `${l.pedidos} ${l.pedidos === 1 ? 'pedido' : 'pedidos'}`} />
            <Ranking titulo="Tipologias mais vendidas" linhas={d.por_tipologia} extra={(l) => `${numero(l.pecas ?? 0)} peças · ${numero(l.m2 ?? 0)} m²`} />
          </div>
        </>
      )}
      {metas && <MetasModal ano={ano} meses={d?.meses ?? []} aoFechar={() => setMetas(false)} aoSalvar={() => { setMetas(false); carregar(); }} />}
    </>
  );
}

function GraficoMeses({ meses, destaque, aoEscolher }: { meses: Dados['meses']; destaque: number | null; aoEscolher: (m: number) => void }) {
  const max = Math.max(1, ...meses.map((m) => Math.max(m.vendido_centavos, m.meta_centavos)));
  const L = 720, A = 230, base = 200, larg = L / 12;
  return (
    <figure className="grafico-fluxo grafico-vendas">
      <svg viewBox={`0 0 ${L} ${A}`} role="img" aria-label="Vendido e meta por mês">
        <line className="eixo" x1={0} x2={L} y1={base} y2={base} />
        {meses.map((m, i) => {
          const h = (m.vendido_centavos / max) * (base - 14);
          const hm = (m.meta_centavos / max) * (base - 14);
          const x = i * larg;
          const bateu = m.meta_centavos > 0 && m.vendido_centavos >= m.meta_centavos;
          return (
            <g key={m.mes} className={`mes ${destaque === m.mes ? 'ativo' : ''}`} onClick={() => aoEscolher(m.mes)} style={{ cursor: 'pointer' }}>
              <rect x={x} y={0} width={larg} height={A} fill="transparent" />
              <rect className={`barra-venda ${bateu ? 'batida' : ''}`} x={x + larg * 0.2} y={base - h} width={larg * 0.6} height={Math.max(h, m.vendido_centavos ? 2 : 0)} rx={3} />
              {m.meta_centavos > 0 && <line className="linha-meta" x1={x + larg * 0.1} x2={x + larg * 0.9} y1={base - hm} y2={base - hm} />}
              <text className="rotulo" x={x + larg / 2} y={base + 16} textAnchor="middle">{MESES[i]}</text>
              <title>{`${MESES[i]}: vendido ${dinheiro(m.vendido_centavos)} em ${m.pedidos} pedidos${m.meta_centavos ? ` · meta ${dinheiro(m.meta_centavos)}` : ''}`}</title>
            </g>
          );
        })}
      </svg>
      <figcaption>
        <span><i className="leg venda" /> Vendido</span>
        <span><i className="leg batida" /> Meta batida</span>
        <span><i className="leg meta" /> Meta</span>
        <span className="suave">Toque num mês para ver o detalhe.</span>
      </figcaption>
    </figure>
  );
}

function Ranking({ titulo, linhas, total, extra, nota }: { titulo: string; linhas: Linha[]; total?: number; extra?: (l: Linha) => string; nota?: string }) {
  const max = Math.max(1, ...linhas.map((l) => l.valor));
  return (
    <section className="cartao ranking">
      <h2>{titulo}</h2>
      {!linhas.length ? (
        <p className="suave">Sem vendas no período.</p>
      ) : (
        <ol>
          {linhas.map((l, k) => (
            <li key={k}>
              <div className="ranking-linha">
                <span className="nome">{l.nome}</span>
                <strong>{dinheiro(l.valor)}</strong>
              </div>
              <div className="ranking-barra"><i style={{ width: `${(l.valor / max) * 100}%` }} /></div>
              <small className="suave">{[extra?.(l), total ? `${Math.round((l.valor / total) * 100)}% do total` : null].filter(Boolean).join(' · ')}</small>
            </li>
          ))}
        </ol>
      )}
      {nota && <p className="suave pequeno">{nota}</p>}
    </section>
  );
}

function MetasModal({ ano, meses, aoFechar, aoSalvar }: { ano: number; meses: Dados['meses']; aoFechar: () => void; aoSalvar: () => void }) {
  const [v, setV] = useState(() => meses.map((m) => (m.meta_centavos ? centavosParaTexto(m.meta_centavos) : '')));
  const [erro, setErro] = useState<string | null>(null);
  const repetir = () => setV(v.map(() => v.find((x) => x) ?? ''));
  async function salvar() {
    const valores = v.map((x) => (x.trim() ? lerDinheiro(x) : 0));
    if (valores.some((x) => x == null || Number.isNaN(x))) return setErro('Confira os valores.');
    try {
      await api.put('/vendas/metas', { ano, metas: valores.map((valor, i) => ({ mes: i + 1, valor_centavos: valor })) });
      avisar('Metas salvas.');
      aoSalvar();
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Erro ao salvar.');
    }
  }
  return (
    <Modal titulo={`Metas de vendas de ${ano}`} aoFechar={aoFechar} rodape={<><button className="secundario" onClick={repetir}>Repetir o 1º valor em todos</button><span className="espaco" /><button className="secundario" onClick={aoFechar}>Cancelar</button><button onClick={salvar}>Salvar metas</button></>}>
      {erro && <div className="aviso erro">{erro}</div>}
      <div className="grade-metas">
        {MESES_LONGOS.map((m, i) => (
          <label key={m} className="campo">
            <span>{m[0].toUpperCase() + m.slice(1)}</span>
            <input value={v[i]} onChange={(e) => setV(v.map((x, k) => (k === i ? e.target.value : x)))} inputMode="decimal" placeholder="0,00" />
          </label>
        ))}
      </div>
    </Modal>
  );
}
