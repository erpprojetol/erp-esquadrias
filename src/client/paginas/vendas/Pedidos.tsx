import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ErroApi } from '../../api';
import { useEu } from '../../App';
import { dinheiro, numero } from '../../formato';
import { dataBR, ETAPAS_PEDIDO, Modal, ROTULO_ETAPA } from '../../componentes/Modal';
import type { Orc } from './Orcamento';

interface Pedido {
  id: number;
  numero: string;
  status: string;
  cliente_nome: string;
  cliente_telefone: string | null;
  cliente_whatsapp: string | null;
  obra_nome: string | null;
  obra_endereco: string | null;
  previsao_entrega: string | null;
  valor_total_centavos: number;
  custo_orcado_centavos: number;
  observacoes: string | null;
  orcamento_id: number;
  criado_em: string;
  atualizado_em: string;
}

interface Detalhe extends Pedido {
  parcelas: { id: number; descricao: string; valor_centavos: number; vencimento: string | null; gatilho: string; lancamento_id: number | null; situacao: string | null; pago_centavos: number | null }[];
  historico: { id: number; status: string | null; anotacao: string | null; usuario_nome: string; criado_em: string }[];
  orcamento: Orc;
}

const hoje = () => new Date().toISOString().slice(0, 10);

/** Painel por etapa: mostra onde cada pedido está e onde há acúmulo ou atraso. */
export function Pedidos() {
  const navegar = useNavigate();
  const [lista, setLista] = useState<Pedido[] | null>(null);
  const [busca, setBusca] = useState('');
  const [encerrados, setEncerrados] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      const q = new URLSearchParams({ ...(encerrados ? {} : { status: 'abertos' }), ...(busca ? { busca } : {}) });
      api.get<Pedido[]>(`/pedidos?${q}`).then(setLista);
    }, 250);
    return () => clearTimeout(t);
  }, [busca, encerrados]);

  const colunas = encerrados ? [...ETAPAS_PEDIDO, { chave: 'cancelado', rotulo: 'Cancelado', acao: '' }] : ETAPAS_PEDIDO.filter((e) => e.chave !== 'concluido');
  const atrasado = (p: Pedido) => p.previsao_entrega && p.previsao_entrega < hoje() && !['concluido', 'cancelado'].includes(p.status);

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>Pedidos</h1>
          <p className="sub">Andamento de cada pedido, da medição à instalação. Os pedidos nascem da aprovação de um orçamento.</p>
        </div>
      </div>
      <div className="barra-ferramentas">
        <input className="busca" type="search" placeholder="Buscar por número, cliente ou obra…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <label className="check-inline">
          <input type="checkbox" checked={encerrados} onChange={(e) => setEncerrados(e.target.checked)} /> Mostrar concluídos e cancelados
        </label>
      </div>

      {!lista ? (
        <div className="cartao vazio">Carregando…</div>
      ) : lista.length === 0 && !busca ? (
        <div className="cartao vazio">
          Nenhum pedido em andamento. Aprove um <Link to="/orcamentos">orçamento</Link> para gerar o primeiro.
        </div>
      ) : (
        <div className="kanban">
          {colunas.map((col) => {
            const doCol = lista.filter((p) => p.status === col.chave);
            const valor = doCol.reduce((s, p) => s + p.valor_total_centavos, 0);
            return (
              <section key={col.chave} className="kanban-coluna">
                <header>
                  <strong>{col.rotulo}</strong>
                  <span className="contador">{doCol.length}</span>
                  {doCol.length > 0 && <small>{dinheiro(valor)}</small>}
                </header>
                {doCol.map((p) => (
                  <button key={p.id} className={`kanban-cartao ${atrasado(p) ? 'atrasado' : ''}`} onClick={() => navegar(`/pedidos/${p.id}`)}>
                    <span className="topo"><code>{p.numero}</code><span>{dinheiro(p.valor_total_centavos)}</span></span>
                    <strong>{p.cliente_nome}</strong>
                    {p.obra_nome && <small>{p.obra_nome}</small>}
                    <small className={atrasado(p) ? 'texto-erro' : ''}>
                      {p.previsao_entrega ? `${atrasado(p) ? 'Atrasado · ' : 'Entrega '}${dataBR(p.previsao_entrega)}` : 'Sem previsão de entrega'}
                    </small>
                  </button>
                ))}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

export function PedidoDetalhe() {
  const { id } = useParams();
  const eu = useEu();
  const [p, setP] = useState<Detalhe | null>(null);
  const [anotacao, setAnotacao] = useState('');
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [cancelar, setCancelar] = useState(false);
  const [editarPrevisao, setEditarPrevisao] = useState(false);

  const carregar = () => api.get<Detalhe>(`/pedidos/${id}`).then(setP);
  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!p) return <div className="cartao vazio">Carregando…</div>;

  const podeEscrever = eu.permissoes.pedidos === 'escrita';
  const encerrado = ['concluido', 'cancelado'].includes(p.status);
  const idx = ETAPAS_PEDIDO.findIndex((e) => e.chave === p.status);
  const proxima = idx >= 0 && idx < ETAPAS_PEDIDO.length - 1 ? ETAPAS_PEDIDO[idx + 1] : null;

  async function andamento(corpo: { status?: string; anotacao?: string }) {
    setMsg(null);
    try {
      await api.post(`/pedidos/${id}/andamento`, corpo);
      setAnotacao('');
      await carregar();
    } catch (e) {
      setMsg({ tipo: 'erro', texto: e instanceof ErroApi ? e.message : 'Erro.' });
    }
  }

  async function anotar(e: FormEvent) {
    e.preventDefault();
    if (anotacao.trim()) andamento({ anotacao });
  }

  return (
    <>
      <p className="trilha"><Link to="/pedidos">Pedidos</Link> / {p.numero}</p>
      <div className="cabecalho-pagina">
        <div>
          <h1>Pedido {p.numero} <span className={`situacao etapa-${p.status}`}>{ROTULO_ETAPA[p.status]}</span></h1>
          <p className="sub">
            {p.cliente_nome}{p.obra_nome && ` · ${p.obra_nome}`} · {dinheiro(p.valor_total_centavos)}
          </p>
        </div>
        <div className="acoes">
          <Link className="botao secundario" to={`/orcamentos/${p.orcamento_id}`}>Orçamento {p.orcamento.numero}</Link>
          {podeEscrever && !encerrado && <button className="secundario perigo" onClick={() => setCancelar(true)}>Cancelar pedido</button>}
          {podeEscrever && proxima && p.status !== 'cancelado' && (
            <button onClick={() => andamento({ status: proxima.chave })}>{ETAPAS_PEDIDO[idx].acao} →</button>
          )}
        </div>
      </div>
      {msg && <div className={`aviso ${msg.tipo}`}>{msg.texto}</div>}

      <ol className={`etapas-pedido ${p.status === 'cancelado' ? 'cancelado' : ''}`}>
        {ETAPAS_PEDIDO.map((e, k) => (
          <li key={e.chave} className={k < idx ? 'feita' : k === idx ? 'atual' : ''}>
            <span className="bolinha">{k < idx || p.status === 'concluido' ? '✓' : k + 1}</span>
            {e.rotulo}
          </li>
        ))}
      </ol>

      <div className="duas-colunas">
        <div>
          <section className="cartao">
            <div className="cartao-titulo"><h2>Itens</h2></div>
            <table className="tabela">
              <thead><tr><th>Ambiente</th><th>Item</th><th className="direita">Medida (mm)</th><th className="direita">Qtd.</th><th className="direita">Total</th></tr></thead>
              <tbody>
                {p.orcamento.itens.map((i) => (
                  <tr key={i.id}>
                    <td>{i.ambiente || '—'}</td>
                    <td><strong>{i.descricao}</strong><small className="linha2">{[i.tipologia_codigo, i.cor_nome].filter(Boolean).join(' · ')}</small></td>
                    <td className="direita">{i.largura_mm ? `${numero(i.largura_mm)} × ${numero(i.altura_mm)}` : '—'}</td>
                    <td className="direita">{i.quantidade}</td>
                    <td className="direita">{dinheiro(i.preco_unit_centavos * i.quantidade)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="cartao">
            <div className="cartao-titulo"><h2>Linha do tempo</h2></div>
            {podeEscrever && (
              <form className="form-linha anotar" onSubmit={anotar}>
                <input value={anotacao} onChange={(e) => setAnotacao(e.target.value)} placeholder="Registrar anotação: ligação, visita, medição, problema…" maxLength={1000} />
                <button type="submit" disabled={!anotacao.trim()}>Registrar</button>
              </form>
            )}
            <ul className="linha-tempo">
              {p.historico.map((h) => (
                <li key={h.id}>
                  <span className="quando">{new Date(h.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
                  <div>
                    {h.status && <strong>Etapa: {ROTULO_ETAPA[h.status]}</strong>}
                    {h.anotacao && <p>{h.anotacao}</p>}
                    <small className="suave">{h.usuario_nome}</small>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside>
          <section className="cartao">
            <h2>Entrega</h2>
            <p className="previsao">
              {p.previsao_entrega ? dataBR(p.previsao_entrega) : 'Sem previsão'}
              {podeEscrever && !encerrado && <button className="secundario" onClick={() => setEditarPrevisao(true)}>Alterar</button>}
            </p>
            {p.obra_endereco && <p className="suave">{p.obra_endereco}</p>}
            {(p.cliente_whatsapp || p.cliente_telefone) && <p className="suave">Contato: {p.cliente_whatsapp || p.cliente_telefone}</p>}
          </section>
          <section className="cartao">
            <h2>Recebimento</h2>
            <ul className="lista-parcelas">
              {p.parcelas.map((pc) => (
                <li key={pc.id}>
                  <div>
                    <strong>{pc.descricao}</strong>
                    <small className="linha2">{pc.vencimento ? `Vence ${dataBR(pc.vencimento)}` : GATILHO[pc.gatilho]}</small>
                  </div>
                  <span className="direita">
                    {dinheiro(pc.valor_centavos)}
                    <small className={`linha2 ${pc.situacao === 'pago' ? 'texto-ok' : ''}`}>
                      {pc.situacao === 'pago' ? 'Recebido ✓' : pc.situacao === 'parcial' ? `Recebido ${dinheiro(pc.pago_centavos)}` : pc.situacao === 'cancelado' ? 'Cancelado' : 'A receber'}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
            {eu.permissoes.financeiro && <Link className="pequeno" to="/financeiro/receber">Ver no contas a receber →</Link>}
          </section>
          <section className="cartao">
            <h2>Custo orçado</h2>
            <div className="linha-total"><span>Custo</span><span>{dinheiro(p.custo_orcado_centavos)}</span></div>
            <div className="linha-total"><span>Margem prevista</span><span>{dinheiro(p.valor_total_centavos - p.custo_orcado_centavos)}</span></div>
            {eu.permissoes.custos && <Link className="pequeno" to={`/custos/${p.id}`}>Ver orçado × realizado →</Link>}
          </section>
        </aside>
      </div>

      {cancelar && (
        <CancelarModal
          aoFechar={() => setCancelar(false)}
          aoConfirmar={async (motivo) => {
            await andamento({ status: 'cancelado', anotacao: motivo });
            setCancelar(false);
          }}
        />
      )}
      {editarPrevisao && (
        <PrevisaoModal
          pedido={p}
          aoFechar={() => setEditarPrevisao(false)}
          aoSalvar={async () => {
            setEditarPrevisao(false);
            await carregar();
          }}
        />
      )}
    </>
  );
}

const GATILHO: Record<string, string> = {
  aprovacao: 'Na aprovação',
  data: 'Data a definir',
  entrega: 'Na entrega',
  instalacao: 'Após a instalação',
  conclusao: 'Na conclusão',
};

function CancelarModal({ aoFechar, aoConfirmar }: { aoFechar: () => void; aoConfirmar: (motivo: string) => void }) {
  const [motivo, setMotivo] = useState('');
  return (
    <Modal
      titulo="Cancelar pedido"
      aoFechar={aoFechar}
      rodape={
        <>
          <span className="espaco" />
          <button type="button" className="secundario" onClick={aoFechar}>Voltar</button>
          <button type="button" className="perigo-cheio" disabled={!motivo.trim()} onClick={() => aoConfirmar(motivo)}>Cancelar pedido</button>
        </>
      }
    >
      <p>O pedido fica registrado como cancelado e não pode mais mudar de etapa.</p>
      <label className="campo"><span>Motivo <span className="obrig">*</span></span><textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={1000} /></label>
    </Modal>
  );
}

function PrevisaoModal({ pedido, aoFechar, aoSalvar }: { pedido: Pedido; aoFechar: () => void; aoSalvar: () => void }) {
  const [data, setData] = useState(pedido.previsao_entrega ?? '');
  return (
    <Modal
      titulo="Previsão de entrega"
      aoFechar={aoFechar}
      rodape={
        <>
          <span className="espaco" />
          <button type="button" className="secundario" onClick={aoFechar}>Cancelar</button>
          <button
            type="button"
            onClick={async () => {
              await api.put(`/pedidos/${pedido.id}`, { previsao_entrega: data || null, observacoes: pedido.observacoes });
              if (data !== (pedido.previsao_entrega ?? '')) await api.post(`/pedidos/${pedido.id}/andamento`, { anotacao: `Previsão de entrega alterada para ${data ? dataBR(data) : 'sem data'}.` });
              aoSalvar();
            }}
          >
            Salvar
          </button>
        </>
      }
    >
      <label className="campo"><span>Data</span><input type="date" value={data} onChange={(e) => setData(e.target.value)} /></label>
    </Modal>
  );
}
