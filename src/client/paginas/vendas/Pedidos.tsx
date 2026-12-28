import { useEffect, useState, type ComponentType, type FormEvent } from 'react';
import { AppWindow, CalendarClock, CircleCheck, Columns3, Factory, Hammer, Package, Ruler, Search, Trash2, TriangleExclamationPoint, X } from 'lucide-react';
import { avisar } from '../../componentes/Toast';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ErroApi } from '../../api';
import { useEu } from '../../App';
import { CustosDoPedido } from '../../componentes/CustosProducao';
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
  custo_producao_centavos?: number;
  custo_compras_centavos?: number;
  observacoes: string | null;
  orcamento_id: number;
  criado_em: string;
  atualizado_em: string;
  pecas: number;
  area_m2: number;
  recebido_centavos: number;
  desde: string | null;
}

interface Detalhe extends Pedido {
  parcelas: { id: number; descricao: string; valor_centavos: number; vencimento: string | null; gatilho: string; lancamento_id: number | null; situacao: string | null; pago_centavos: number | null }[];
  historico: { id: number; status: string | null; anotacao: string | null; usuario_nome: string; criado_em: string }[];
  orcamento: Orc;
}

const hoje = () => new Date().toISOString().slice(0, 10);

/** Painel de produção: um cartão por pedido, arrastável entre as etapas. */
export function Pedidos() {
  const navegar = useNavigate();
  const eu = useEu();
  const podeMover = eu.permissoes.pedidos === 'escrita';
  const [lista, setLista] = useState<Pedido[] | null>(null);
  const [busca, setBusca] = useState('');
  const [soAtrasados, setSoAtrasados] = useState(false);
  const [encerrados, setEncerrados] = useState(false);
  const [arrastando, setArrastando] = useState<number | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);

  const carregar = () => {
    const q = new URLSearchParams({ ...(encerrados ? {} : { status: 'abertos' }), ...(busca ? { busca } : {}) });
    return api.get<Pedido[]>(`/pedidos?${q}`).then(setLista);
  };
  useEffect(() => {
    const t = setTimeout(carregar, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca, encerrados]);

  const hojeIso = hoje();
  const atrasado = (p: Pedido) => !!p.previsao_entrega && p.previsao_entrega < hojeIso && !['concluido', 'cancelado'].includes(p.status);
  const diasAte = (iso: string) => Math.round((new Date(iso + 'T12:00:00').getTime() - new Date(hojeIso + 'T12:00:00').getTime()) / 86_400_000);
  const colunas = encerrados ? [...ETAPAS_PEDIDO, { chave: 'cancelado', rotulo: 'Cancelado', acao: '' }] : ETAPAS_PEDIDO.filter((e) => e.chave !== 'concluido');
  const visiveis = (lista ?? []).filter((p) => !soAtrasados || atrasado(p));
  const totalAtrasados = (lista ?? []).filter(atrasado).length;

  async function mover(id: number, destino: string) {
    const p = lista?.find((x) => x.id === id);
    if (!p || p.status === destino) return;
    if (['concluido', 'cancelado'].includes(p.status)) return avisar('Pedido encerrado não muda de etapa.', 'erro');
    if (destino === 'cancelado') return navegar(`/pedidos/${id}`);
    const anterior = lista;
    setLista((l) => l!.map((x) => (x.id === id ? { ...x, status: destino } : x))); // resposta imediata na tela
    try {
      await api.post(`/pedidos/${id}/andamento`, { status: destino });
      avisar(`Pedido ${p.numero} → ${ROTULO_ETAPA[destino]}`);
      carregar();
    } catch (e) {
      setLista(anterior);
      avisar(e instanceof ErroApi ? e.message : 'Não foi possível mover.', 'erro');
    }
  }

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>Produção</h1>
          <p className="sub">{podeMover ? 'Arraste os cartões para mudar a etapa.' : 'Andamento de cada pedido.'} Pedidos nascem da aprovação de um orçamento.</p>
        </div>
        <Link className="botao secundario" to="/pedidos/excluidos"><Trash2 size={15} /> Excluídos</Link>
      </div>
      <div className="barra-ferramentas">
        <div className="campo-icone">
          <Search size={16} />
          <input type="search" placeholder="Buscar por número, cliente ou obra…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <button className={`chip ${soAtrasados ? 'ativa' : ''}`} onClick={() => setSoAtrasados(!soAtrasados)}>
          <TriangleExclamationPoint size={13} /> Atrasados {totalAtrasados > 0 && `(${totalAtrasados})`}
        </button>
        <label className="check-inline">
          <input type="checkbox" checked={encerrados} onChange={(e) => setEncerrados(e.target.checked)} /> Mostrar concluídos e cancelados
        </label>
      </div>

      {!lista ? (
        <div className="cartao vazio">Carregando…</div>
      ) : lista.length === 0 && !busca ? (
        <div className="cartao estado-vazio">
          <Columns3 size={32} />
          <strong>Nenhum pedido em andamento</strong>
          Aprove um <Link to="/orcamentos">orçamento</Link> para gerar o primeiro pedido.
        </div>
      ) : (
        <div className="kanban" style={{ ['--colunas' as string]: colunas.length }}>
          {colunas.map((col) => {
            const doCol = visiveis.filter((p) => p.status === col.chave);
            const valor = doCol.reduce((s, p) => s + p.valor_total_centavos, 0);
            const Ic = ICONE_ETAPA[col.chave] ?? Columns3;
            return (
              <section
                key={col.chave}
                className={`kanban-coluna ${sobre === col.chave ? 'sobre' : ''}`}
                onDragOver={(e) => { if (podeMover && arrastando) { e.preventDefault(); setSobre(col.chave); } }}
                onDragLeave={() => setSobre((s) => (s === col.chave ? null : s))}
                onDrop={(e) => {
                  e.preventDefault();
                  setSobre(null);
                  const id = arrastando;
                  setArrastando(null);
                  if (id) mover(id, col.chave);
                }}
              >
                <header>
                  <Ic size={15} />
                  <strong>{col.rotulo}</strong>
                  <span className="contador">{doCol.length}</span>
                  {doCol.length > 0 && <small>{dinheiro(valor)}</small>}
                </header>
                {doCol.length === 0 && <div className="kanban-vazio">{podeMover ? 'Arraste um pedido para cá' : 'Vazio'}</div>}
                {doCol.map((p) => {
                  const dias = p.previsao_entrega ? diasAte(p.previsao_entrega) : null;
                  const pctRecebido = p.valor_total_centavos ? Math.min(100, (p.recebido_centavos / p.valor_total_centavos) * 100) : 0;
                  return (
                    <button
                      key={p.id}
                      className={`kanban-cartao ${arrastando === p.id ? 'arrastando' : ''}`}
                      draggable={podeMover && !['concluido', 'cancelado'].includes(p.status)}
                      onDragStart={(e) => { setArrastando(p.id); e.dataTransfer.effectAllowed = 'move'; }}
                      onDragEnd={() => { setArrastando(null); setSobre(null); }}
                      onClick={() => navegar(`/pedidos/${p.id}`)}
                    >
                      <span className="topo"><code>{p.numero}</code><span>{dinheiro(p.valor_total_centavos)}</span></span>
                      <span className="cliente">{p.cliente_nome}</span>
                      {p.obra_nome && <span className="obra">{p.obra_nome}</span>}
                      <span className="metas">
                        {dias == null ? (
                          <span className="meta"><CalendarClock size={12} /> Sem previsão</span>
                        ) : (
                          <span className={`meta ${dias < 0 && !['concluido', 'cancelado'].includes(p.status) ? 'atrasado' : dias <= 5 && !['concluido', 'cancelado'].includes(p.status) ? 'proximo' : ''}`}>
                            <CalendarClock size={12} />
                            {dias < 0 && !['concluido', 'cancelado'].includes(p.status) ? `${-dias}d de atraso` : dias === 0 ? 'Entrega hoje' : dataBR(p.previsao_entrega)}
                          </span>
                        )}
                        {p.pecas > 0 && <span className="meta"><AppWindow size={12} /> {p.pecas} {p.pecas === 1 ? 'peça' : 'peças'}</span>}
                        {p.area_m2 > 0 && <span className="meta"><Ruler size={12} /> {numero(p.area_m2)} m²</span>}
                      </span>
                      <span className="recebido-barra" title={`Recebido ${dinheiro(p.recebido_centavos)}`}><span style={{ display: 'block', height: '100%', width: `${pctRecebido}%`, background: 'var(--ok)' }} /></span>
                      <span className="rodape">
                        <span>Recebido {Math.round(pctRecebido)}%</span>
                        {p.desde && <span>nesta etapa há {Math.max(0, -diasAte(p.desde.slice(0, 10)))}d</span>}
                      </span>
                    </button>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

const ICONE_ETAPA: Record<string, ComponentType<{ size?: number }>> = {
  medicao: Ruler,
  producao: Factory,
  pronto: Package,
  instalacao: Hammer,
  concluido: CircleCheck,
  cancelado: X,
};

export function PedidoDetalhe() {
  const { id } = useParams();
  const eu = useEu();
  const [p, setP] = useState<Detalhe | null>(null);
  const [anotacao, setAnotacao] = useState('');
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [cancelar, setCancelar] = useState(false);
  const [excluir, setExcluir] = useState(false);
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
          {podeEscrever && <button className="secundario perigo" onClick={() => setExcluir(true)}><Trash2 size={15} /> Excluir</button>}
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

          {eu.permissoes.custos && (
            <CustosDoPedido pedidoId={p.id} podeEditar={eu.permissoes.custos === 'escrita' && p.status !== 'cancelado'} custoOrcado={p.custo_orcado_centavos} aoMudar={carregar} />
          )}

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
          {eu.permissoes.custos && <CustoAteAgora p={p} />}
        </aside>
      </div>

      {excluir && <ExcluirModal pedidoId={p.id} aoFechar={() => setExcluir(false)} />}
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

export interface ResumoExclusao {
  pedido: { numero: string; cliente_nome: string };
  receber: { quantidade: number; total_centavos: number };
  recebimentos: { quantidade: number; total_centavos: number };
  pagar_vinculado: { quantidade: number; total_centavos: number };
  custos_producao: { quantidade: number; total_centavos: number };
}

/** Exclusão definitiva: mostra tudo o que vai junto antes de confirmar. */
function ExcluirModal({ pedidoId, aoFechar }: { pedidoId: number; aoFechar: () => void }) {
  const navegar = useNavigate();
  const [r, setR] = useState<ResumoExclusao | null>(null);
  const [ciente, setCiente] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    api.get<ResumoExclusao>(`/pedidos/${pedidoId}/exclusao`).then(setR).catch((e) => setErro(e instanceof ErroApi ? e.message : 'Erro.'));
  }, [pedidoId]);

  const temFinanceiro = !!r && r.receber.quantidade > 0;
  async function confirmar() {
    setEnviando(true);
    try {
      const res = await api.delete<{ orcamento_id: number }>(`/pedidos/${pedidoId}`, { confirmo: true });
      avisar(`Pedido ${r?.pedido.numero} excluído.`);
      navegar(`/pedidos`, { replace: true });
      void res;
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Erro ao excluir.');
      setEnviando(false);
    }
  }

  return (
    <Modal
      titulo={r ? `Excluir pedido ${r.pedido.numero}?` : 'Excluir pedido'}
      aoFechar={aoFechar}
      rodape={
        <>
          <span className="espaco" />
          <button type="button" className="secundario" onClick={aoFechar}>Voltar</button>
          <button type="button" className="perigo-cheio" disabled={!r || (temFinanceiro && !ciente) || enviando} onClick={confirmar}>
            <Trash2 size={15} /> {temFinanceiro ? 'Excluir pedido e lançamentos' : 'Excluir pedido'}
          </button>
        </>
      }
    >
      {erro && <div className="aviso erro">{erro}</div>}
      {!r ? (
        !erro && <p className="suave">Verificando o que está ligado a este pedido…</p>
      ) : (
        <>
          <p>O pedido de <strong>{r.pedido.cliente_nome}</strong> será apagado de vez. Esta ação não pode ser desfeita.</p>
          <DetalhesExclusaoPedido r={r} />
          <p className="suave pequeno">Uma cópia de tudo fica guardada no histórico de alterações (auditoria).</p>
          {temFinanceiro && (
            <label className="check-inline"><input type="checkbox" checked={ciente} onChange={(e) => setCiente(e.target.checked)} /> Entendi: excluir o pedido e todos os lançamentos de contas a receber dele.</label>
          )}
        </>
      )}
    </Modal>
  );
}

/** Aviso do que vai junto ao excluir um pedido (usado também na exclusão do orçamento). */
export function DetalhesExclusaoPedido({ r, doOrcamento }: { r: ResumoExclusao; doOrcamento?: boolean }) {
  const temFinanceiro = r.receber.quantidade > 0;
  return (
    <>
          {temFinanceiro ? (
            <div className="aviso alerta" style={{ display: 'grid', gap: '0.35rem' }}>
              <strong className="icone-texto"><TriangleExclamationPoint size={16} /> Este pedido tem lançamentos no contas a receber</strong>
              <span>
                {r.receber.quantidade} {r.receber.quantidade === 1 ? 'conta' : 'contas'} a receber, somando <b>{dinheiro(r.receber.total_centavos)}</b>, serão excluídas junto.
              </span>
              {r.recebimentos.quantidade > 0 && (
                <span>
                  Isso inclui <b>{dinheiro(r.recebimentos.total_centavos)}</b> já recebidos ({r.recebimentos.quantidade} {r.recebimentos.quantidade === 1 ? 'recebimento' : 'recebimentos'}): o saldo das contas bancárias vai diminuir nesse valor.
                </span>
              )}
            </div>
          ) : (
            <p className="suave">Não há contas a receber ligadas a este pedido.</p>
          )}
          <ul className="lista-exclusao">
            <li>{doOrcamento ? `O pedido ${r.pedido.numero}, com parcelas, histórico e etapas` : 'Parcelas, histórico e etapas do pedido'}</li>
            {r.custos_producao.quantidade > 0 && <li>{r.custos_producao.quantidade} lançamentos de custos da produção ({dinheiro(r.custos_producao.total_centavos)})</li>}
            {r.pagar_vinculado.quantidade > 0 && (
              <li>{r.pagar_vinculado.quantidade} {r.pagar_vinculado.quantidade === 1 ? 'conta a pagar continua' : 'contas a pagar continuam'} no financeiro ({dinheiro(r.pagar_vinculado.total_centavos)}), só sem o vínculo com o pedido</li>
            )}
            {!doOrcamento && <li>O orçamento volta para “enviado” e pode ser aprovado de novo</li>}
          </ul>
    </>
  );
}

/** Custo real lançado até agora e a margem atual do pedido (atualiza a cada custo lançado). */
function CustoAteAgora({ p }: { p: Detalhe }) {
  const real = (p.custo_producao_centavos ?? 0) + (p.custo_compras_centavos ?? 0);
  const margem = p.valor_total_centavos - real;
  const pctMargem = p.valor_total_centavos ? (margem / p.valor_total_centavos) * 100 : 0;
  const pctGasto = p.valor_total_centavos ? Math.min(100, (real / p.valor_total_centavos) * 100) : 0;
  const passou = p.custo_orcado_centavos > 0 && real > p.custo_orcado_centavos;
  return (
    <section className="cartao custo-agora">
      <h2>Custo e margem</h2>
      <div className="linha-total"><span>Valor do pedido</span><span>{dinheiro(p.valor_total_centavos)}</span></div>
      <div className="linha-total destaque"><span>Custo real até agora</span><strong className={passou ? 'texto-erro' : ''}>{dinheiro(real)}</strong></div>
      <div className="barra-custo" aria-hidden="true"><i style={{ width: `${pctGasto}%` }} className={margem < 0 ? 'negativa' : passou ? 'alerta' : ''} /></div>
      <small className="suave">
        {[p.custo_producao_centavos ? `Produção ${dinheiro(p.custo_producao_centavos)}` : null, p.custo_compras_centavos ? `Compras ${dinheiro(p.custo_compras_centavos)}` : null].filter(Boolean).join(' · ') || 'Nenhum custo lançado ainda'}
      </small>
      <div className="linha-total destaque-margem"><span>Margem atual</span><span className={margem < 0 ? 'texto-erro' : ''}>{dinheiro(margem)} · {numero(Math.round(pctMargem * 10) / 10)}%</span></div>
      <div className="linha-total suave"><span>Custo orçado</span><span>{p.custo_orcado_centavos ? dinheiro(p.custo_orcado_centavos) : 'sem composição'}</span></div>
      {passou && <small className="texto-erro">O custo real já passou do orçado em {dinheiro(real - p.custo_orcado_centavos)}.</small>}
      <Link className="pequeno" to={`/custos/${p.id}`}>Ver orçado × realizado →</Link>
    </section>
  );
}
