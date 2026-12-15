import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api';
import { useEu } from '../../App';
import { dinheiro, numero } from '../../formato';
import { dataBR, ROTULO_ETAPA } from '../../componentes/Modal';
import { CustosDoPedido } from '../../componentes/CustosProducao';

interface Resumo {
  id: number;
  numero: string;
  status: string;
  cliente_nome: string;
  obra_nome: string | null;
  valor_total_centavos: number;
  custo_orcado_centavos: number;
  custo_realizado_centavos: number;
  recebido_centavos: number;
  impostos_estimados_centavos: number;
  margem_orcada_centavos: number;
  margem_orcada_percentual: number;
  margem_real_centavos: number;
  margem_real_percentual: number;
  consumo_percentual: number;
}

const corConsumo = (pct: number, concluido: boolean) => (pct > 100 ? 'estouro' : pct > 90 || (concluido && pct < 50) ? 'atencao' : 'ok');

export function CustosPedidos() {
  const navegar = useNavigate();
  const [situacao, setSituacao] = useState('abertos');
  const [d, setD] = useState<{ aliquota_impostos: number; pedidos: Resumo[] } | null>(null);

  useEffect(() => {
    api.get<typeof d>(`/custos/pedidos?situacao=${situacao}`).then(setD);
  }, [situacao]);

  const tot = d?.pedidos.reduce(
    (s, p) => ({ valor: s.valor + p.valor_total_centavos, orcado: s.orcado + p.custo_orcado_centavos, real: s.real + p.custo_realizado_centavos }),
    { valor: 0, orcado: 0, real: 0 },
  );

  return (
    <>
      <h1>Custo por pedido</h1>
      <p className="sub">
        Orçado (composição das tipologias, congelada na aprovação) × realizado (custos lançados na produção + contas a pagar ligadas ao pedido).
        {d && d.aliquota_impostos > 0 && ` Margens já descontam ${numero(d.aliquota_impostos)}% de impostos estimados.`}
      </p>
      <div className="barra-ferramentas">
        <div className="abas">
          {[['abertos', 'Em andamento'], ['concluidos', 'Concluídos'], ['todos', 'Todos']].map(([v, r]) => (
            <button key={v} className={situacao === v ? 'ativa' : ''} onClick={() => setSituacao(v)}>{r}</button>
          ))}
        </div>
        {d && d.aliquota_impostos === 0 && <span className="suave pequeno">Dica: informe a alíquota média de impostos em Configurações para ver a margem líquida.</span>}
      </div>

      {!d ? (
        <div className="cartao vazio">Carregando…</div>
      ) : d.pedidos.length === 0 ? (
        <div className="cartao vazio">Nenhum pedido nesta situação.</div>
      ) : (
        <>
          <table className="tabela clicavel">
            <thead>
              <tr>
                <th>Pedido</th>
                <th className="direita">Valor</th>
                <th className="direita">Custo orçado</th>
                <th className="direita">Custo realizado</th>
                <th style={{ width: 160 }}>Consumo do orçado</th>
                <th className="direita">Margem orçada</th>
                <th className="direita">Margem atual</th>
              </tr>
            </thead>
            <tbody>
              {d.pedidos.map((p) => (
                <tr key={p.id} onClick={() => navegar(`/custos/${p.id}`)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && navegar(`/custos/${p.id}`)}>
                  <td>
                    <code>{p.numero}</code> <strong>{p.cliente_nome}</strong>
                    <small className="linha2">{[p.obra_nome, ROTULO_ETAPA[p.status]].filter(Boolean).join(' · ')}</small>
                  </td>
                  <td className="direita">{dinheiro(p.valor_total_centavos)}</td>
                  <td className="direita">{dinheiro(p.custo_orcado_centavos)}</td>
                  <td className="direita">{dinheiro(p.custo_realizado_centavos)}</td>
                  <td>
                    <div className={`medidor ${corConsumo(p.consumo_percentual, p.status === 'concluido')}`}>
                      <div style={{ width: `${Math.min(p.consumo_percentual, 100)}%` }} />
                    </div>
                    <small className="suave">{numero(p.consumo_percentual)}%{p.consumo_percentual > 100 && ' · estourou'}</small>
                  </td>
                  <td className="direita">{numero(p.margem_orcada_percentual)}%</td>
                  <td className={`direita ${p.margem_real_percentual < p.margem_orcada_percentual ? 'texto-erro' : 'texto-ok-suave'}`}>
                    <strong>{numero(p.margem_real_percentual)}%</strong>
                    <small className="linha2">{dinheiro(p.margem_real_centavos)}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {tot && (
            <div className="rodape-lista totais-rodape">
              <span>Vendido: <strong>{dinheiro(tot.valor)}</strong></span>
              <span>Custo orçado: <strong>{dinheiro(tot.orcado)}</strong></span>
              <span>Custo realizado: <strong>{dinheiro(tot.real)}</strong></span>
            </div>
          )}
          <p className="suave pequeno">
            Em pedidos em andamento, a margem atual é alta porque nem todas as compras foram lançadas ainda. Ela fica definitiva quando o pedido é concluído.
          </p>
        </>
      )}
    </>
  );
}

interface Detalhe extends Resumo {
  aliquota_impostos: number;
  linhas: { chave: string; rotulo: string; orcado_centavos: number; compras_centavos: number; producao_centavos: number; realizado_centavos: number; pago_centavos: number; diferenca_centavos: number }[];
  despesas: { id: number; descricao: string; valor_centavos: number; pago_centavos: number; situacao: string; competencia: string; categoria_nome: string; fornecedor_nome: string | null; documento: string | null }[];
}

export function CustoPedido() {
  const { id } = useParams();
  const eu = useEu();
  const [d, setD] = useState<Detalhe | null>(null);
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    api.get<Detalhe>(`/custos/pedidos/${id}`).then(setD);
  }, [id, versao]);
  if (!d) return <div className="cartao vazio">Carregando…</div>;
  const maior = Math.max(1, ...d.linhas.flatMap((l) => [l.orcado_centavos, l.realizado_centavos]));

  return (
    <>
      <p className="trilha"><Link to="/custos">Custo por pedido</Link> / {d.numero}</p>
      <div className="cabecalho-pagina">
        <div>
          <h1>Pedido {d.numero}</h1>
          <p className="sub">{d.cliente_nome}{d.obra_nome && ` · ${d.obra_nome}`} · {ROTULO_ETAPA[d.status]}</p>
        </div>
        <div className="acoes">
          <Link className="botao secundario" to={`/pedidos/${d.id}`}>Ver pedido</Link>
          {eu.permissoes.financeiro === 'escrita' && <Link className="botao" to={`/financeiro/pagar?novo=1&pedido=${d.id}`}>+ Lançar despesa da obra</Link>}
        </div>
      </div>

      <div className="grade-kpi">
        <div className="cartao kpi">
          <span>Valor do pedido</span>
          <strong>{dinheiro(d.valor_total_centavos)}</strong>
          <small>Recebido: {dinheiro(d.recebido_centavos)}</small>
        </div>
        <div className="cartao kpi">
          <span>Custo orçado → realizado</span>
          <strong>{dinheiro(d.custo_realizado_centavos)}</strong>
          <small>de {dinheiro(d.custo_orcado_centavos)} orçados ({numero(d.consumo_percentual ?? Math.round((d.custo_realizado_centavos / (d.custo_orcado_centavos || 1)) * 1000) / 10)}%)</small>
        </div>
        <div className="cartao kpi destaque">
          <span>Margem {d.status === 'concluido' ? 'final' : 'atual'}</span>
          <strong>{dinheiro(d.margem_real_centavos)}</strong>
          <small>
            Orçada: {dinheiro(d.margem_orcada_centavos)}
            {d.aliquota_impostos > 0 && ` · já descontados ${dinheiro(d.impostos_estimados_centavos)} de impostos (${numero(d.aliquota_impostos)}%)`}
          </small>
        </div>
      </div>

      <section className="cartao">
        <h2>Orçado × realizado por tipo de custo</h2>
        <table className="tabela comparativo">
          <thead><tr><th>Custo</th><th className="direita">Orçado</th><th className="direita">Realizado</th><th className="direita">Diferença</th><th style={{ width: '32%' }} /></tr></thead>
          <tbody>
            {d.linhas.map((l) => (
              <tr key={l.chave}>
                <td>
                  <strong>{l.rotulo}</strong>
                  {l.realizado_centavos > 0 && (
                    <small className="linha2">
                      {[l.producao_centavos > 0 && `Produção: ${dinheiro(l.producao_centavos)}`, l.compras_centavos > 0 && `Compras: ${dinheiro(l.compras_centavos)} (pago ${dinheiro(l.pago_centavos)})`].filter(Boolean).join(' · ')}
                    </small>
                  )}
                </td>
                <td className="direita">{dinheiro(l.orcado_centavos)}</td>
                <td className="direita">{dinheiro(l.realizado_centavos)}</td>
                <td className={`direita ${l.diferenca_centavos > 0 ? 'texto-erro' : ''}`}>{l.diferenca_centavos > 0 ? '+' : ''}{dinheiro(l.diferenca_centavos)}</td>
                <td>
                  <div className="barras-comp">
                    <div className="orcado" style={{ width: `${(l.orcado_centavos / maior) * 100}%` }} title="Orçado" />
                    <div className={`realizado ${l.realizado_centavos > l.orcado_centavos ? 'estouro' : ''}`} style={{ width: `${(l.realizado_centavos / maior) * 100}%` }} title="Realizado" />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="legenda-comp"><span className="leg orcado">Orçado</span><span className="leg realizado">Realizado</span></p>
      </section>

      <CustosDoPedido pedidoId={d.id} podeEditar={eu.permissoes.custos === 'escrita' && d.status !== 'cancelado'} custoOrcado={d.custo_orcado_centavos} aoMudar={() => setVersao((v) => v + 1)} />

      <section className="cartao">
        <h2>Compras e despesas do contas a pagar</h2>
        {d.despesas.length === 0 ? (
          <p className="vazio">Nenhuma despesa ligada a este pedido ainda. Ao lançar uma compra ou despesa no contas a pagar, escolha este pedido no campo "Pedido / obra".</p>
        ) : (
          <table className="tabela compacta">
            <thead><tr><th>Competência</th><th>Descrição</th><th>Categoria</th><th className="direita">Valor</th><th>Situação</th></tr></thead>
            <tbody>
              {d.despesas.map((x) => (
                <tr key={x.id}>
                  <td>{dataBR(x.competencia)}</td>
                  <td>{x.descricao}<small className="linha2">{[x.fornecedor_nome, x.documento && `Doc. ${x.documento}`].filter(Boolean).join(' · ')}</small></td>
                  <td className="suave">{x.categoria_nome}</td>
                  <td className="direita">{dinheiro(x.valor_centavos)}</td>
                  <td>{x.situacao === 'pago' ? 'Pago' : x.situacao === 'parcial' ? 'Parcial' : 'A pagar'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
