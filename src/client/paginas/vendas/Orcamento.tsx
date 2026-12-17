import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ErroApi } from '../../api';
import { useEu } from '../../App';
import { centavosParaTexto, dinheiro, lerDinheiro, lerNumero, numero, numeroParaTexto, ROTULOS } from '../../formato';
import { dataBR, Modal, STATUS_ORCAMENTO } from '../../componentes/Modal';
import { avisar } from '../../componentes/Toast';
import { DetalhesExclusaoPedido, type ResumoExclusao } from './Pedidos';
import { Copy, Eye, MessageSquareText, Send, Trash2 } from 'lucide-react';

export interface Totais {
  custo_centavos: number;
  subtotal_centavos: number;
  desconto_centavos: number;
  frete_centavos: number;
  instalacao_centavos: number;
  total_centavos: number;
  margem_centavos: number;
  margem_percentual: number;
  area_m2: number;
}

export interface ItemOrc {
  id: number;
  ambiente: string | null;
  tipologia_id: number | null;
  tipologia_codigo: string | null;
  descricao: string;
  largura_mm: number | null;
  altura_mm: number | null;
  quantidade: number;
  cor_id: number | null;
  cor_nome: string | null;
  custo_unit_centavos: number;
  markup_percentual: number;
  preco_unit_centavos: number;
  preco_manual: number;
  calculo_json: string | null;
}

export interface Orc {
  id: number;
  vendedor_id: number | null;
  comissao_percentual: number | null;
  numero: string;
  status: string;
  cliente_id: number;
  cliente_nome: string;
  cliente_documento: string | null;
  cliente_telefone: string | null;
  cliente_whatsapp: string | null;
  cliente_email: string | null;
  cliente_cidade: string | null;
  cliente_uf: string | null;
  obra_nome: string | null;
  obra_endereco: string | null;
  validade: string | null;
  cor_id: number | null;
  cor_nome: string | null;
  markup_percentual: number;
  desconto_percentual: number;
  frete_centavos: number;
  instalacao_centavos: number;
  condicoes_pagamento: string | null;
  prazo_entrega: string | null;
  condicao_pagamento_id: number | null;
  prazo_entrega_id: number | null;
  condicao_nome: string | null;
  prazo_nome: string | null;
  parcelas_sugeridas: { descricao: string; valor_centavos: number; gatilho: string; vencimento: string | null }[];
  vencimentos_personalizados?: boolean;
  previsao_sugerida: string | null;
  observacoes: string | null;
  observacoes_internas: string | null;
  motivo_recusa: string | null;
  vendedor_nome: string | null;
  pedido_id: number | null;
  criado_em: string;
  itens: ItemOrc[];
  totais: Totais;
}

type Opcao = { id: number; nome: string; codigo?: string; total_itens?: number };

export function Orcamento() {
  const { id } = useParams();
  const eu = useEu();
  const navegar = useNavigate();
  const [orc, setOrc] = useState<Orc | null>(null);
  const [cores, setCores] = useState<Opcao[]>([]);
  const [tipologias, setTipologias] = useState<Opcao[]>([]);
  const [condicoes, setCondicoes] = useState<Opcao[]>([]);
  const [prazos, setPrazos] = useState<Opcao[]>([]);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [itemAberto, setItemAberto] = useState<ItemOrc | 'novo' | null>(null);
  const [aprovar, setAprovar] = useState(false);
  const [recusar, setRecusar] = useState(false);
  const [excluir, setExcluir] = useState(false);
  const [enviarLink, setEnviarLink] = useState(false);
  const [link, setLink] = useState<LinkInfo | null>(null);
  useEffect(() => {
    api.get<LinkInfo | null>(`/orcamentos/${id}/link`).then(setLink).catch(() => {});
  }, [id, enviarLink, orc?.status]);
  const [dadosAbertos, setDadosAbertos] = useState(false);

  const carregar = () => api.get<Orc>(`/orcamentos/${id}`).then(setOrc);
  useEffect(() => {
    carregar();
    api.get<Opcao[]>('/cadastros/cores?situacao=ativos').then(setCores);
    api.get<Opcao[]>('/cadastros/tipologias?situacao=ativos').then(setTipologias);
    api.get<Opcao[]>('/cadastros/condicoes?situacao=ativos').then(setCondicoes);
    api.get<Opcao[]>('/cadastros/prazos?situacao=ativos').then(setPrazos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!orc) return <div className="cartao vazio">Carregando…</div>;

  const podeEscrever = eu.permissoes.pedidos === 'escrita';
  const editavel = podeEscrever && ['rascunho', 'enviado'].includes(orc.status);

  async function acao(fn: () => Promise<unknown>, sucesso?: string) {
    setMsg(null);
    try {
      await fn();
      if (sucesso) setMsg({ tipo: 'ok', texto: sucesso });
    } catch (e) {
      setMsg({ tipo: 'erro', texto: e instanceof ErroApi ? e.message : 'Erro inesperado.' });
    }
  }

  const situacao = (status: string) => acao(async () => setOrc(await api.post<Orc>(`/orcamentos/${id}/situacao`, { status })));

  return (
    <>
      <p className="trilha"><Link to="/orcamentos">Orçamentos</Link> / {orc.numero}</p>
      <div className="cabecalho-pagina">
        <div>
          <h1>
            Orçamento {orc.numero} <span className={`situacao ${orc.status}`}>{STATUS_ORCAMENTO[orc.status]}</span>
          </h1>
          <p className="sub">
            {orc.cliente_nome}
            {orc.obra_nome && ` · ${orc.obra_nome}`} · válido até {dataBR(orc.validade)}
          </p>
        </div>
        <div className="acoes">
          {podeEscrever && ['rascunho', 'enviado'].includes(orc.status) && orc.itens.length > 0 && (
            <button className="whatsapp" onClick={() => setEnviarLink(true)}><Send size={15} /> Enviar pelo WhatsApp</button>
          )}
          <Link className="botao secundario" to={`/orcamentos/${orc.id}/proposta`}>Proposta / imprimir</Link>
          {editavel && orc.status === 'rascunho' && <button className="secundario" onClick={() => situacao('enviado')}>Marcar como enviado</button>}
          {editavel && <button className="secundario" onClick={() => setRecusar(true)}>Recusado</button>}
          {podeEscrever && (
            <button className="secundario" onClick={() => acao(async () => navegar(`/orcamentos/${(await api.post<Orc>(`/orcamentos/${id}/duplicar`, {})).id}`))}>
              {orc.status === 'aprovado' ? 'Duplicar como novo' : 'Nova revisão'}
            </button>
          )}
          {podeEscrever && ['recusado', 'cancelado'].includes(orc.status) && <button className="secundario" onClick={() => situacao('rascunho')}>Reabrir</button>}
          {podeEscrever && <button className="secundario perigo" onClick={() => setExcluir(true)}><Trash2 size={15} /> Excluir</button>}
          {editavel && <button onClick={() => setAprovar(true)} disabled={!orc.itens.length}>Aprovar e gerar pedido</button>}
          {orc.pedido_id && <Link className="botao" to={`/pedidos/${orc.pedido_id}`}>Ver pedido →</Link>}
        </div>
      </div>

      {msg && <div className={`aviso ${msg.tipo}`}>{msg.texto}</div>}
      {link && <SituacaoLink l={link} />}
      {orc.status === 'recusado' && orc.motivo_recusa && <div className="aviso erro">Motivo da recusa: {orc.motivo_recusa}</div>}
      {orc.status === 'aprovado' && <div className="aviso ok">Orçamento aprovado. Os valores estão congelados; para mudanças, duplique.</div>}

      <div className="duas-colunas">
        <div>
          <section className="cartao">
            <div className="cartao-titulo">
              <h2>Itens</h2>
              {editavel && (
                <div className="acoes">
                  {orc.itens.some((i) => i.tipologia_id) && (
                    <button className="secundario" onClick={() => acao(async () => setOrc(await api.post<Orc>(`/orcamentos/${id}/recalcular`, {})), 'Custos atualizados com os preços atuais dos materiais.')}>
                      Recalcular custos
                    </button>
                  )}
                  <button onClick={() => setItemAberto('novo')}>+ Adicionar item</button>
                </div>
              )}
            </div>
            {orc.itens.length === 0 ? (
              <p className="vazio">Nenhum item. Adicione as esquadrias pelas tipologias ou como item avulso.</p>
            ) : (
              <div className="tabela-rolavel">
                <table className="tabela clicavel itens-orc">
                  <thead>
                    <tr><th>Ambiente</th><th>Item</th><th className="direita">Medida (mm)</th><th className="direita">Qtd.</th><th className="direita">Custo un.</th><th className="direita">Preço un.</th><th className="direita">Total</th></tr>
                  </thead>
                  <tbody>
                    {orc.itens.map((i) => (
                      <tr key={i.id} onClick={() => setItemAberto(i)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setItemAberto(i)}>
                        <td>{i.ambiente || '—'}</td>
                        <td>
                          <strong>{i.descricao}</strong>
                          <small className="linha2">
                            {[i.tipologia_codigo, i.cor_nome].filter(Boolean).join(' · ') || 'Item avulso'}
                            {i.preco_manual && i.tipologia_id ? ' · preço manual' : ''}
                          </small>
                        </td>
                        <td className="direita">{i.largura_mm ? `${numero(i.largura_mm)} × ${numero(i.altura_mm)}` : '—'}</td>
                        <td className="direita">{i.quantidade}</td>
                        <td className="direita suave">{dinheiro(i.custo_unit_centavos)}</td>
                        <td className="direita">{dinheiro(i.preco_unit_centavos)}</td>
                        <td className="direita"><strong>{dinheiro(i.preco_unit_centavos * i.quantidade)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="cartao">
            <div className="cartao-titulo">
              <h2>Dados do orçamento</h2>
              <button className="secundario" onClick={() => setDadosAbertos(!dadosAbertos)}>{dadosAbertos ? 'Fechar' : editavel ? 'Editar' : 'Ver'}</button>
            </div>
            {dadosAbertos ? (
              <DadosOrcamento orc={orc} cores={cores} condicoes={condicoes} prazos={prazos} editavel={editavel} aoSalvar={(o) => { setOrc(o); setDadosAbertos(false); setMsg({ tipo: 'ok', texto: 'Dados salvos.' }); }} />
            ) : (
              <dl className="dados-resumo">
                <div><dt>Obra</dt><dd>{orc.obra_nome || '—'}{orc.obra_endereco && <small className="linha2">{orc.obra_endereco}</small>}</dd></div>
                <div><dt>Cor padrão</dt><dd>{orc.cor_nome || '—'}</dd></div>
                <div><dt>Margem padrão</dt><dd>{numero(orc.markup_percentual)}% sobre o custo</dd></div>
                <div><dt>Pagamento</dt><dd>{orc.condicao_nome || orc.condicoes_pagamento || '—'}</dd></div>
                <div><dt>Prazo de entrega</dt><dd>{orc.prazo_nome || orc.prazo_entrega || '—'}</dd></div>
                {orc.observacoes_internas && <div><dt>Obs. internas</dt><dd>{orc.observacoes_internas}</dd></div>}
              </dl>
            )}
          </section>
        </div>

        <aside className="cartao resumo-orc">
          <h2>Resumo</h2>
          <Totais t={orc.totais} desconto={orc.desconto_percentual} />
          <div className="margem">
            <div className="margem-barra" aria-hidden="true">
              <div style={{ width: `${Math.max(0, Math.min(100, orc.totais.margem_percentual))}%` }} />
            </div>
            <div className="linha-total"><span>Custo</span><span>{dinheiro(orc.totais.custo_centavos)}</span></div>
            <div className="linha-total destaque-margem">
              <span>Margem bruta</span>
              <span>{dinheiro(orc.totais.margem_centavos)} · {numero(orc.totais.margem_percentual)}%</span>
            </div>
            <small>Antes de impostos e despesas fixas. Só aparece aqui, nunca na proposta.</small>
          </div>
          {orc.parcelas_sugeridas.length > 0 && orc.status !== 'aprovado' && (
            <div className="parcelas-previa">
              <h3>{orc.condicao_nome}</h3>
              {orc.parcelas_sugeridas.map((pc, k) => (
                <div key={k} className="linha-total">
                  <span>{pc.descricao}<small className="linha2">{pc.vencimento ? (pc.gatilho === 'aprovacao' ? 'na aprovação' : orc.vencimentos_personalizados ? `vence em ${dataBR(pc.vencimento)}` : `se aprovado hoje: ${dataBR(pc.vencimento)}`) : pc.gatilho === 'entrega' ? 'na entrega' : 'após a instalação'}</small></span>
                  <span>{dinheiro(pc.valor_centavos)}</span>
                </div>
              ))}
            </div>
          )}
          {orc.totais.area_m2 > 0 && <p className="suave pequeno">Área total: {numero(orc.totais.area_m2)} m² · {dinheiro(Math.round(orc.totais.total_centavos / orc.totais.area_m2))}/m²</p>}
        </aside>
      </div>

      {itemAberto && (
        <ItemModal
          orc={orc}
          item={itemAberto === 'novo' ? null : itemAberto}
          tipologias={tipologias}
          cores={cores}
          editavel={editavel}
          aoFechar={() => setItemAberto(null)}
          aoSalvar={(o) => { setOrc(o); setItemAberto(null); }}
        />
      )}
      {aprovar && <AprovarModal orc={orc} aoFechar={() => setAprovar(false)} aoAprovar={(pid) => navegar(`/pedidos/${pid}`)} />}
      {recusar && (
        <RecusarModal
          aoFechar={() => setRecusar(false)}
          aoConfirmar={(motivo) => acao(async () => { setOrc(await api.post<Orc>(`/orcamentos/${id}/situacao`, { status: 'recusado', motivo })); setRecusar(false); })}
        />
      )}
      {enviarLink && <EnviarLinkModal orc={orc} aoFechar={() => setEnviarLink(false)} aoEnviar={carregar} />}
      {excluir && <ExcluirOrcamentoModal orcamentoId={orc.id} aoFechar={() => setExcluir(false)} />}
    </>
  );
}

export function Totais({ t, desconto }: { t: Totais; desconto: number }) {
  return (
    <div className="totais-lista">
      <div className="linha-total"><span>Itens</span><span>{dinheiro(t.subtotal_centavos)}</span></div>
      {t.desconto_centavos > 0 && <div className="linha-total"><span>Desconto ({numero(desconto)}%)</span><span>− {dinheiro(t.desconto_centavos)}</span></div>}
      {t.instalacao_centavos > 0 && <div className="linha-total"><span>Instalação</span><span>{dinheiro(t.instalacao_centavos)}</span></div>}
      {t.frete_centavos > 0 && <div className="linha-total"><span>Frete</span><span>{dinheiro(t.frete_centavos)}</span></div>}
      <div className="linha-total total"><span>Total</span><span>{dinheiro(t.total_centavos)}</span></div>
    </div>
  );
}

function DadosOrcamento({ orc, cores, condicoes, prazos, editavel, aoSalvar }: { orc: Orc; cores: Opcao[]; condicoes: Opcao[]; prazos: Opcao[]; editavel: boolean; aoSalvar: (o: Orc) => void }) {
  const [f, setF] = useState({
    obra_nome: orc.obra_nome ?? '',
    obra_endereco: orc.obra_endereco ?? '',
    validade: orc.validade ?? '',
    cor_id: orc.cor_id ? String(orc.cor_id) : '',
    markup: numeroParaTexto(orc.markup_percentual),
    desconto: numeroParaTexto(orc.desconto_percentual),
    frete: centavosParaTexto(orc.frete_centavos),
    instalacao: centavosParaTexto(orc.instalacao_centavos),
    condicao_pagamento_id: orc.condicao_pagamento_id ? String(orc.condicao_pagamento_id) : '',
    prazo_entrega_id: orc.prazo_entrega_id ? String(orc.prazo_entrega_id) : '',
    observacoes: orc.observacoes ?? '',
    observacoes_internas: orc.observacoes_internas ?? '',
    vendedor_id: orc.vendedor_id ? String(orc.vendedor_id) : '',
  });
  // Parcelas da condição escolhida, com as datas que o usuário pode trocar.
  const [parcelas, setParcelas] = useState<Orc['parcelas_sugeridas']>(orc.parcelas_sugeridas);
  const [datasMexidas, setDatasMexidas] = useState(false);
  useEffect(() => {
    if (!f.condicao_pagamento_id) return setParcelas([]);
    if (Number(f.condicao_pagamento_id) === orc.condicao_pagamento_id) return setParcelas(orc.parcelas_sugeridas);
    api.post<Orc['parcelas_sugeridas']>(`/orcamentos/${orc.id}/simular-parcelas`, { condicao_pagamento_id: Number(f.condicao_pagamento_id) }).then((p) => { setParcelas(p); setDatasMexidas(false); }).catch(() => setParcelas([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.condicao_pagamento_id]);
  const [vendedores, setVendedores] = useState<{ id: number; nome: string; comissao_percentual: number }[]>([]);
  useEffect(() => {
    api.get<typeof vendedores>('/orcamentos/vendedores').then(setVendedores).catch(() => {});
  }, []);
  const [erro, setErro] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const markup = lerNumero(f.markup);
    const desconto = lerNumero(f.desconto) ?? 0;
    const frete = lerDinheiro(f.frete) ?? 0;
    const instalacao = lerDinheiro(f.instalacao) ?? 0;
    if (markup == null || [markup, desconto, frete, instalacao].some(Number.isNaN)) return setErro('Confira os valores numéricos.');
    try {
      aoSalvar(
        await api.put<Orc>(`/orcamentos/${orc.id}`, {
          cliente_id: orc.cliente_id,
          obra_nome: f.obra_nome,
          obra_endereco: f.obra_endereco,
          validade: f.validade,
          cor_id: f.cor_id ? Number(f.cor_id) : null,
          markup_percentual: markup,
          desconto_percentual: desconto,
          frete_centavos: frete,
          instalacao_centavos: instalacao,
          condicao_pagamento_id: f.condicao_pagamento_id ? Number(f.condicao_pagamento_id) : null,
          prazo_entrega_id: f.prazo_entrega_id ? Number(f.prazo_entrega_id) : null,
          observacoes: f.observacoes,
          observacoes_internas: f.observacoes_internas,
          ...(f.vendedor_id ? { vendedor_id: Number(f.vendedor_id) } : {}),
          ...(datasMexidas ? { vencimentos: parcelas.map((p) => (p.gatilho === 'data' ? p.vencimento : null)) } : {}),
        }),
      );
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message + (err.detalhes ? ' ' + err.detalhes.map((d) => d.mensagem).join('; ') : '') : 'Erro ao salvar.');
    }
  }

  return (
    <form onSubmit={salvar}>
      {erro && <div className="aviso erro">{erro}</div>}
      <fieldset disabled={!editavel} className="grade-campos">
        <label className="campo metade"><span>Nome da obra</span><input value={f.obra_nome} onChange={set('obra_nome')} maxLength={200} /></label>
        <label className="campo metade"><span>Endereço da obra</span><input value={f.obra_endereco} onChange={set('obra_endereco')} maxLength={300} /></label>
        <label className="campo terco"><span>Validade</span><input type="date" value={f.validade} onChange={set('validade')} /></label>
        <label className="campo terco">
          <span>Cor padrão</span>
          <select value={f.cor_id} onChange={set('cor_id')}>
            <option value="">—</option>
            {cores.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
        <label className="campo terco"><span>Margem padrão (% sobre custo)</span><input value={f.markup} onChange={set('markup')} inputMode="decimal" /></label>
        <label className="campo terco"><span>Desconto (%)</span><input value={f.desconto} onChange={set('desconto')} inputMode="decimal" /></label>
        <label className="campo terco"><span>Instalação (R$)</span><input value={f.instalacao} onChange={set('instalacao')} inputMode="decimal" placeholder="0,00" /></label>
        <label className="campo terco"><span>Frete (R$)</span><input value={f.frete} onChange={set('frete')} inputMode="decimal" placeholder="0,00" /></label>
        <label className="campo metade">
          <span>Condição de pagamento</span>
          <select value={f.condicao_pagamento_id} onChange={set('condicao_pagamento_id')}>
            <option value="">—</option>
            {condicoes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          <small>As parcelas são geradas automaticamente na aprovação.</small>
        </label>
        {parcelas.some((p) => p.gatilho === 'data') && (
          <div className="campo inteira datas-parcelas">
            <span>Datas das parcelas <small className="suave">(sugeridas pela condição; toque para trocar)</small></span>
            <div className="lista-datas">
              {parcelas.map((p, k) => (
                <div key={k} className="data-parcela">
                  <span className="dp-desc">{p.descricao}</span>
                  <strong>{dinheiro(p.valor_centavos)}</strong>
                  {p.gatilho === 'data' ? (
                    <input
                      type="date"
                      value={p.vencimento ?? ''}
                      onChange={(e) => {
                        setParcelas(parcelas.map((x, i) => (i === k ? { ...x, vencimento: e.target.value || null } : x)));
                        setDatasMexidas(true);
                      }}
                      aria-label={`Vencimento de ${p.descricao}`}
                    />
                  ) : (
                    <span className="suave">{p.gatilho === 'aprovacao' ? 'na aprovação' : p.gatilho === 'entrega' ? 'na entrega' : 'após a instalação'}</span>
                  )}
                </div>
              ))}
            </div>
            {(datasMexidas || orc.vencimentos_personalizados) && (
              <button
                type="button"
                className="link-acao"
                onClick={() =>
                  api.post<Orc['parcelas_sugeridas']>(`/orcamentos/${orc.id}/simular-parcelas`, { condicao_pagamento_id: Number(f.condicao_pagamento_id) }).then((p) => {
                    setParcelas(p);
                    setDatasMexidas(true);
                  })
                }
              >
                Voltar às datas sugeridas
              </button>
            )}
          </div>
        )}
        <label className="campo metade">
          <span>Prazo de entrega</span>
          <select value={f.prazo_entrega_id} onChange={set('prazo_entrega_id')}>
            <option value="">—</option>
            {prazos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          <small>Define a previsão de entrega do pedido.</small>
        </label>
        <label className="campo metade">
          <span>Vendedor</span>
          <select value={f.vendedor_id} onChange={set('vendedor_id')}>
            <option value="">—</option>
            {vendedores.map((v) => <option key={v.id} value={v.id}>{v.nome}{v.comissao_percentual ? ` · comissão ${numero(v.comissao_percentual)}%` : ''}</option>)}
          </select>
        </label>
        <label className="campo inteira"><span>Observações (aparecem na proposta)</span><textarea value={f.observacoes} onChange={set('observacoes')} rows={3} maxLength={2000} /></label>
        <label className="campo inteira"><span>Observações internas (só no sistema)</span><textarea value={f.observacoes_internas} onChange={set('observacoes_internas')} rows={2} maxLength={2000} /></label>
      </fieldset>
      {editavel && (
        <div className="rodape-form">
          <small className="suave">Itens que seguem a margem padrão acompanham a nova margem.</small>
          <button type="submit">Salvar dados</button>
        </div>
      )}
    </form>
  );
}

function ItemModal(p: {
  orc: Orc;
  item: ItemOrc | null;
  tipologias: Opcao[];
  cores: Opcao[];
  editavel: boolean;
  aoFechar: () => void;
  aoSalvar: (o: Orc) => void;
}) {
  const i = p.item;
  const [avulso, setAvulso] = useState(i ? !i.tipologia_id : false);
  const [f, setF] = useState({
    ambiente: i?.ambiente ?? '',
    tipologia_id: i?.tipologia_id ? String(i.tipologia_id) : '',
    descricao: i?.descricao ?? '',
    largura: i?.largura_mm ? String(i.largura_mm) : '',
    altura: i?.altura_mm ? String(i.altura_mm) : '',
    quantidade: String(i?.quantidade ?? 1),
    cor_id: i?.cor_id ? String(i.cor_id) : p.orc.cor_id ? String(p.orc.cor_id) : '',
    markup: numeroParaTexto(i?.markup_percentual ?? p.orc.markup_percentual),
    preco_manual: !!(i?.preco_manual && i.tipologia_id),
    preco: i ? centavosParaTexto(i.preco_unit_centavos) : '',
    custo: i && !i.tipologia_id ? centavosParaTexto(i.custo_unit_centavos) : '',
  });
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    const corpo = avulso
      ? {
          ambiente: f.ambiente,
          descricao: f.descricao,
          quantidade: Number(f.quantidade),
          largura_mm: f.largura ? Number(f.largura) : null,
          altura_mm: f.altura ? Number(f.altura) : null,
          cor_id: f.cor_id ? Number(f.cor_id) : null,
          preco_manual: true,
          preco_unit_centavos: lerDinheiro(f.preco),
          custo_unit_centavos: lerDinheiro(f.custo) ?? 0,
        }
      : {
          ambiente: f.ambiente,
          tipologia_id: Number(f.tipologia_id),
          descricao: f.descricao || null,
          largura_mm: Number(f.largura),
          altura_mm: Number(f.altura),
          quantidade: Number(f.quantidade),
          cor_id: f.cor_id ? Number(f.cor_id) : null,
          markup_percentual: lerNumero(f.markup),
          preco_manual: f.preco_manual,
          preco_unit_centavos: f.preco_manual ? lerDinheiro(f.preco) : null,
        };
    if (Object.values(corpo).some((v) => typeof v === 'number' && Number.isNaN(v))) return setErro('Confira os números informados.');
    setSalvando(true);
    try {
      p.aoSalvar(i ? await api.put<Orc>(`/orcamentos/${p.orc.id}/itens/${i.id}`, corpo) : await api.post<Orc>(`/orcamentos/${p.orc.id}/itens`, corpo));
    } catch (err) {
      setErro(err instanceof ErroApi ? [err.message, ...(err.detalhes?.map((d) => d.mensagem) ?? [])].join(' ') : 'Erro ao salvar.');
    } finally {
      setSalvando(false);
    }
  }

  async function excluir() {
    if (!i || !confirm('Remover este item do orçamento?')) return;
    p.aoSalvar(await api.delete<Orc>(`/orcamentos/${p.orc.id}/itens/${i.id}`));
  }

  const calculo = i?.calculo_json ? (JSON.parse(i.calculo_json) as any) : null;

  return (
    <Modal
      titulo={i ? 'Item do orçamento' : 'Adicionar item'}
      aoFechar={p.aoFechar}
      largo
      rodape={
        <>
          {i && p.editavel && <button type="button" className="secundario perigo" onClick={excluir}>Remover item</button>}
          <span className="espaco" />
          <button type="button" className="secundario" onClick={p.aoFechar}>{p.editavel ? 'Cancelar' : 'Fechar'}</button>
          {p.editavel && <button type="submit" form="form-item" disabled={salvando}>{salvando ? 'Calculando…' : i ? 'Salvar' : 'Adicionar'}</button>}
        </>
      }
    >
      {!i && (
        <div className="abas mb">
          <button type="button" className={!avulso ? 'ativa' : ''} onClick={() => setAvulso(false)}>Pela tipologia</button>
          <button type="button" className={avulso ? 'ativa' : ''} onClick={() => setAvulso(true)}>Item avulso</button>
        </div>
      )}
      {erro && <div className="aviso erro">{erro}</div>}
      <form id="form-item" onSubmit={salvar}>
        <fieldset disabled={!p.editavel} className="grade-campos">
          <label className="campo metade"><span>Ambiente / local</span><input value={f.ambiente} onChange={set('ambiente')} maxLength={100} placeholder="Ex.: Sala, Suíte, Fachada" /></label>
          {!avulso ? (
            <label className="campo metade">
              <span>Tipologia <span className="obrig">*</span></span>
              <select required value={f.tipologia_id} onChange={set('tipologia_id')}>
                <option value="">Escolha…</option>
                {p.tipologias.map((t) => <option key={t.id} value={t.id} disabled={!t.total_itens}>{t.codigo} · {t.nome}{t.total_itens ? '' : ' (sem composição)'}</option>)}
              </select>
            </label>
          ) : (
            <label className="campo metade"><span>Descrição <span className="obrig">*</span></span><input required value={f.descricao} onChange={set('descricao')} maxLength={300} placeholder="Ex.: Box de vidro, serviço de reparo" /></label>
          )}
          <label className="campo terco"><span>Largura (mm){!avulso && <span className="obrig"> *</span>}</span><input required={!avulso} value={f.largura} onChange={set('largura')} inputMode="numeric" /></label>
          <label className="campo terco"><span>Altura (mm){!avulso && <span className="obrig"> *</span>}</span><input required={!avulso} value={f.altura} onChange={set('altura')} inputMode="numeric" /></label>
          <label className="campo terco"><span>Quantidade <span className="obrig">*</span></span><input required value={f.quantidade} onChange={set('quantidade')} inputMode="numeric" /></label>
          <label className="campo terco">
            <span>Cor</span>
            <select value={f.cor_id} onChange={set('cor_id')}>
              <option value="">—</option>
              {p.cores.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
          {!avulso ? (
            <>
              <label className="campo terco"><span>Margem (% sobre custo)</span><input value={f.markup} onChange={set('markup')} inputMode="decimal" disabled={f.preco_manual} /></label>
              <label className="campo terco check">
                <input type="checkbox" checked={f.preco_manual} onChange={(e) => setF({ ...f, preco_manual: e.target.checked })} />
                <span>Definir preço manualmente</span>
              </label>
              {f.preco_manual && <label className="campo terco"><span>Preço unitário (R$)</span><input required value={f.preco} onChange={set('preco')} inputMode="decimal" /></label>}
              {!i && <label className="campo inteira"><span>Descrição (opcional)</span><input value={f.descricao} onChange={set('descricao')} maxLength={300} placeholder="Se vazio, usa o nome da tipologia" /></label>}
            </>
          ) : (
            <>
              <label className="campo terco"><span>Custo unitário (R$)</span><input value={f.custo} onChange={set('custo')} inputMode="decimal" placeholder="0,00" /></label>
              <label className="campo terco"><span>Preço unitário (R$) <span className="obrig">*</span></span><input required value={f.preco} onChange={set('preco')} inputMode="decimal" /></label>
            </>
          )}
        </fieldset>
      </form>

      {calculo && (
        <details className="detalhe-calculo">
          <summary>Ver composição calculada ({calculo.itens.length} itens · custo {dinheiro(calculo.total_centavos)})</summary>
          <table className="tabela compacta">
            <tbody>
              {calculo.itens.map((c: any, k: number) => (
                <tr key={k}>
                  <td>{c.posicao || c.material_descricao}<small className="linha2">{c.material_codigo}</small></td>
                  <td className="direita">{[c.largura_mm, c.comprimento_mm].filter((x: any) => x != null).map(numero).join(' × ')}</td>
                  <td className="direita">{numero(c.consumo)} {ROTULOS.unidade[c.unidade as keyof typeof ROTULOS.unidade]}</td>
                  <td className="direita">{dinheiro(c.custo_centavos)}</td>
                </tr>
              ))}
              {calculo.acrescimo_cor_centavos > 0 && <tr><td>Acréscimo da cor ({calculo.cor_nome})</td><td /><td /><td className="direita">{dinheiro(calculo.acrescimo_cor_centavos)}</td></tr>}
              <tr><td>Mão de obra</td><td /><td /><td className="direita">{dinheiro(calculo.mao_obra_centavos)}</td></tr>
            </tbody>
          </table>
          {calculo.avisos?.map((a: string) => <div key={a} className="aviso">{a}</div>)}
        </details>
      )}
    </Modal>
  );
}

const GATILHOS = [
  { valor: 'aprovacao', rotulo: 'Na aprovação' },
  { valor: 'data', rotulo: 'Em data definida' },
  { valor: 'entrega', rotulo: 'Na entrega' },
  { valor: 'instalacao', rotulo: 'Após a instalação' },
  { valor: 'conclusao', rotulo: 'Na conclusão' },
];

function AprovarModal({ orc, aoFechar, aoAprovar }: { orc: Orc; aoFechar: () => void; aoAprovar: (pedidoId: number) => void }) {
  const total = orc.totais.total_centavos;
  const dividir = (percentuais: number[]) => {
    const vals = percentuais.map((pc) => Math.round((total * pc) / 100));
    vals[vals.length - 1] += total - vals.reduce((s, v) => s + v, 0);
    return vals;
  };
  const iniciais = dividir([50, 30, 20]);
  const [parcelas, setParcelas] = useState(
    orc.parcelas_sugeridas.length
      ? orc.parcelas_sugeridas.map((pc) => ({ descricao: pc.descricao, valor: centavosParaTexto(pc.valor_centavos), gatilho: pc.gatilho, vencimento: pc.gatilho === 'data' ? pc.vencimento ?? '' : '' }))
      : [
          { descricao: 'Sinal', valor: centavosParaTexto(iniciais[0]), gatilho: 'aprovacao', vencimento: '' },
          { descricao: 'Na entrega', valor: centavosParaTexto(iniciais[1]), gatilho: 'entrega', vencimento: '' },
          { descricao: 'Após a instalação', valor: centavosParaTexto(iniciais[2]), gatilho: 'instalacao', vencimento: '' },
        ],
  );
  const [previsao, setPrevisao] = useState(orc.previsao_sugerida ?? '');
  const [erro, setErro] = useState<string | null>(null);
  const soma = parcelas.reduce((s, p) => s + (lerDinheiro(p.valor) || 0), 0);
  const diferenca = total - soma;
  const mudar = (k: number, campo: string, v: string) => setParcelas(parcelas.map((p, i) => (i === k ? { ...p, [campo]: v } : p)));

  async function confirmar() {
    setErro(null);
    try {
      const r = await api.post<{ pedido_id: number }>(`/orcamentos/${orc.id}/aprovar`, {
        previsao_entrega: previsao || null,
        parcelas: parcelas.map((p) => ({ descricao: p.descricao, valor_centavos: lerDinheiro(p.valor), gatilho: p.gatilho, vencimento: p.vencimento || null })),
      });
      aoAprovar(r.pedido_id);
    } catch (e) {
      setErro(e instanceof ErroApi ? [e.message, ...(e.detalhes?.map((d) => d.mensagem) ?? [])].join(' ') : 'Erro ao aprovar.');
    }
  }

  return (
    <Modal
      titulo={`Aprovar orçamento ${orc.numero}`}
      aoFechar={aoFechar}
      largo
      rodape={
        <>
          <span className="espaco" />
          <button type="button" className="secundario" onClick={aoFechar}>Cancelar</button>
          <button type="button" onClick={confirmar} disabled={diferenca !== 0}>Aprovar e gerar pedido</button>
        </>
      }
    >
      <p>
        Total aprovado: <strong>{dinheiro(total)}</strong>.
        {orc.condicao_nome ? <> Parcelas geradas pela condição <strong>{orc.condicao_nome}</strong>; ajuste se o cliente negociou diferente.</> : ' Defina como o cliente vai pagar.'}{' '}
        Elas entram no contas a receber.
      </p>
      {erro && <div className="aviso erro">{erro}</div>}
      <table className="tabela parcelas">
        <thead><tr><th>Parcela</th><th>Quando</th><th>Vencimento</th><th className="direita">Valor (R$)</th><th /></tr></thead>
        <tbody>
          {parcelas.map((p, k) => (
            <tr key={k}>
              <td><input value={p.descricao} onChange={(e) => mudar(k, 'descricao', e.target.value)} maxLength={100} /></td>
              <td>
                <select value={p.gatilho} onChange={(e) => mudar(k, 'gatilho', e.target.value)}>
                  {GATILHOS.map((g) => <option key={g.valor} value={g.valor}>{g.rotulo}</option>)}
                </select>
              </td>
              <td><input type="date" value={p.vencimento} onChange={(e) => mudar(k, 'vencimento', e.target.value)} required={p.gatilho === 'data'} /></td>
              <td><input className="direita" value={p.valor} onChange={(e) => mudar(k, 'valor', e.target.value)} inputMode="decimal" /></td>
              <td>{parcelas.length > 1 && <button type="button" className="icone remover" onClick={() => setParcelas(parcelas.filter((_, i) => i !== k))} aria-label="Remover parcela">×</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="rodape-form">
        <div className="acoes">
          <button type="button" className="secundario" onClick={() => setParcelas([...parcelas, { descricao: `Parcela ${parcelas.length + 1}`, valor: centavosParaTexto(Math.max(diferenca, 0)), gatilho: 'data', vencimento: '' }])}>+ Parcela</button>
          <button type="button" className="secundario" onClick={() => { const v = dividir(parcelas.map(() => 100 / parcelas.length)); setParcelas(parcelas.map((p, i) => ({ ...p, valor: centavosParaTexto(v[i]) }))); }}>Dividir igualmente</button>
        </div>
        <span className={diferenca === 0 ? 'texto-ok' : 'texto-erro'}>
          {diferenca === 0 ? 'Soma confere ✓' : `${diferenca > 0 ? 'Faltam' : 'Sobram'} ${dinheiro(Math.abs(diferenca))}`}
        </span>
      </div>
      <label className="campo" style={{ maxWidth: 320, marginTop: '1rem' }}>
        <span>Previsão de entrega{orc.prazo_nome && ` (${orc.prazo_nome})`}</span>
        <input type="date" value={previsao} onChange={(e) => setPrevisao(e.target.value)} />
      </label>
    </Modal>
  );
}

function RecusarModal({ aoFechar, aoConfirmar }: { aoFechar: () => void; aoConfirmar: (motivo: string) => void }) {
  const [motivo, setMotivo] = useState('');
  const sugestoes = ['Preço acima do esperado', 'Fechou com concorrente', 'Obra adiada', 'Sem retorno do cliente'];
  return (
    <Modal
      titulo="Marcar como recusado"
      aoFechar={aoFechar}
      rodape={
        <>
          <span className="espaco" />
          <button type="button" className="secundario" onClick={aoFechar}>Cancelar</button>
          <button type="button" onClick={() => aoConfirmar(motivo)}>Confirmar</button>
        </>
      }
    >
      <p className="suave">Registrar o motivo ajuda a entender por que orçamentos não fecham.</p>
      <div className="chips">
        {sugestoes.map((s) => <button key={s} type="button" className={`chip ${motivo === s ? 'ativa' : ''}`} onClick={() => setMotivo(s)}>{s}</button>)}
      </div>
      <label className="campo"><span>Motivo</span><textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={500} /></label>
    </Modal>
  );
}

/** Exclusão do orçamento; se ele já virou pedido, mostra o que vai junto. */
function ExcluirOrcamentoModal({ orcamentoId, aoFechar }: { orcamentoId: number; aoFechar: () => void }) {
  const navegar = useNavigate();
  const [r, setR] = useState<{ orcamento: { numero: string; cliente_nome: string; itens: number }; pedido: ResumoExclusao | null } | null>(null);
  const [ciente, setCiente] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    api.get<typeof r>(`/orcamentos/${orcamentoId}/exclusao`).then(setR).catch((e) => setErro(e instanceof ErroApi ? e.message : 'Erro.'));
  }, [orcamentoId]);
  const precisaCiente = !!r?.pedido;
  async function confirmar() {
    setEnviando(true);
    try {
      await api.delete(`/orcamentos/${orcamentoId}`, { confirmo: true });
      avisar(`Orçamento ${r?.orcamento.numero} excluído.`);
      navegar('/orcamentos', { replace: true });
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Erro ao excluir.');
      setEnviando(false);
    }
  }
  return (
    <Modal
      titulo={r ? `Excluir orçamento ${r.orcamento.numero}?` : 'Excluir orçamento'}
      aoFechar={aoFechar}
      rodape={
        <>
          <span className="espaco" />
          <button type="button" className="secundario" onClick={aoFechar}>Voltar</button>
          <button type="button" className="perigo-cheio" disabled={!r || (precisaCiente && !ciente) || enviando} onClick={confirmar}>
            <Trash2 size={15} /> {r?.pedido ? 'Excluir orçamento e pedido' : 'Excluir orçamento'}
          </button>
        </>
      }
    >
      {erro && <div className="aviso erro">{erro}</div>}
      {!r ? (
        !erro && <p className="suave">Verificando o que está ligado a este orçamento…</p>
      ) : (
        <>
          <p>
            O orçamento de <strong>{r.orcamento.cliente_nome}</strong>, com {r.orcamento.itens} {r.orcamento.itens === 1 ? 'item' : 'itens'}, será apagado de vez. Esta ação não pode ser desfeita.
          </p>
          {r.pedido ? (
            <>
              <div className="aviso info"><span>Este orçamento já foi aprovado e virou o pedido <strong>{r.pedido.pedido.numero}</strong>. O pedido também será excluído.</span></div>
              <DetalhesExclusaoPedido r={r.pedido} doOrcamento />
            </>
          ) : null}
          <p className="suave pequeno">Uma cópia de tudo fica guardada no histórico de alterações (auditoria).</p>
          {precisaCiente && (
            <label className="check-inline"><input type="checkbox" checked={ciente} onChange={(e) => setCiente(e.target.checked)} /> Entendi: excluir o orçamento, o pedido{r.pedido!.receber.quantidade > 0 ? ' e as contas a receber dele' : ''}.</label>
          )}
        </>
      )}
    </Modal>
  );
}

interface LinkInfo {
  id: number;
  expira_em: string;
  revogado: number;
  visualizacoes: number;
  visualizado_em: string | null;
  resposta: 'aprovado' | 'ajuste' | null;
  resposta_nome: string | null;
  resposta_mensagem: string | null;
  respondido_em: string | null;
  criado_em: string;
}

const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** Mostra se o cliente abriu o link e o que respondeu. */
function SituacaoLink({ l }: { l: LinkInfo }) {
  if (l.resposta === 'ajuste')
    return (
      <div className="aviso alerta">
        <MessageSquareText size={16} />
        <span><strong>{l.resposta_nome} pediu ajuste</strong> em {dataHora(l.respondido_em!)}: “{l.resposta_mensagem}”. Faça uma nova revisão e envie o link de novo.</span>
      </div>
    );
  if (l.resposta === 'aprovado')
    return <div className="aviso ok"><span>Aprovado pelo cliente pelo link: <strong>{l.resposta_nome}</strong>, em {dataHora(l.respondido_em!)}.</span></div>;
  if (l.revogado) return null;
  return (
    <div className="aviso info">
      <Eye size={16} />
      <span>
        Link enviado em {dataHora(l.criado_em)} (vale até {dataBR(l.expira_em)}).{' '}
        {l.visualizacoes ? <>O cliente abriu <strong>{l.visualizacoes} {l.visualizacoes === 1 ? 'vez' : 'vezes'}</strong>, a última em {dataHora(l.visualizado_em!)}.</> : 'O cliente ainda não abriu.'}
      </span>
    </div>
  );
}

/** Gera o link seguro da proposta e abre o WhatsApp com a mensagem pronta. */
function EnviarLinkModal({ orc, aoFechar, aoEnviar }: { orc: Orc; aoFechar: () => void; aoEnviar: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [expira, setExpira] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [telefone, setTelefone] = useState(orc.cliente_whatsapp || orc.cliente_telefone || '');
  const [gerando, setGerando] = useState(false);

  async function gerar() {
    setGerando(true);
    try {
      const r = await api.post<{ token: string; expira_em: string }>(`/orcamentos/${orc.id}/link`, {});
      setUrl(`${window.location.origin}/p/${r.token}`);
      setExpira(r.expira_em);
      aoEnviar();
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Erro ao gerar o link.');
    } finally {
      setGerando(false);
    }
  }
  // Pessoa: primeiro nome; empresa (Ltda, SPE, S.A.…): nome completo.
  const empresa = /\b(ltda|spe|s\.?a\.?|eireli|me|epp|construtora|incorporadora|arquitetura|hotel|cl[ií]nica)\b/i.test(orc.cliente_nome);
  const primeiroNome = empresa ? orc.cliente_nome : orc.cliente_nome.split(' ')[0];
  const mensagem = url
    ? `Olá, ${primeiroNome}! Segue a proposta ${orc.numero}${orc.obra_nome ? ` (${orc.obra_nome})` : ''}, no valor de ${dinheiro(orc.totais.total_centavos)}.\n\nVocê pode ver todos os itens e aprovar direto pelo link:\n${url}\n\nVálida até ${dataBR(expira)}. Qualquer dúvida, estou à disposição.`
    : '';
  const digitos = telefone.replace(/\D/g, '');
  const numeroWa = digitos.length >= 12 ? digitos : digitos.length >= 10 ? `55${digitos}` : '';
  const linkWa = `https://wa.me/${numeroWa}?text=${encodeURIComponent(mensagem)}`;

  return (
    <Modal titulo="Enviar proposta pelo WhatsApp" aoFechar={aoFechar} rodape={<><span className="espaco" /><button className="secundario" onClick={aoFechar}>Fechar</button></>}>
      {erro && <div className="aviso erro">{erro}</div>}
      {!url ? (
        <>
          <p>O sistema cria um link seguro onde o cliente vê a proposta e pode <strong>aprovar</strong> ou <strong>pedir ajuste</strong>. Ao aprovar, o pedido e as parcelas são gerados sozinhos.</p>
          <ul className="lista-exclusao">
            <li>O link vale até a validade do orçamento ({orc.validade ? dataBR(orc.validade) : 'em 15 dias'}).</li>
            <li>Se você gerar um link novo, o anterior deixa de funcionar.</li>
            {!orc.condicao_pagamento_id && <li><strong>Este orçamento não tem condição de pagamento.</strong> Se o cliente aprovar, será lançada uma parcela única na aprovação.</li>}
          </ul>
          <button onClick={gerar} disabled={gerando}><Send size={15} /> {gerando ? 'Gerando…' : 'Gerar link'}</button>
        </>
      ) : (
        <>
          <label className="campo"><span>WhatsApp do cliente</span><input value={telefone} onChange={(e) => setTelefone(e.target.value)} inputMode="tel" placeholder="(41) 99999-9999" /></label>
          <div className="mensagem-acesso">{mensagem}</div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <a className="botao whatsapp" href={linkWa} target="_blank" rel="noreferrer"><Send size={15} /> Abrir no WhatsApp</a>
            <button className="secundario" onClick={() => navigator.clipboard.writeText(mensagem).then(() => avisar('Mensagem copiada.'))}><Copy size={14} /> Copiar mensagem</button>
            <button className="secundario" onClick={() => navigator.clipboard.writeText(url).then(() => avisar('Link copiado.'))}><Copy size={14} /> Copiar só o link</button>
          </div>
          {!numeroWa && <p className="suave pequeno">Sem número: o WhatsApp abre para você escolher o contato.</p>}
        </>
      )}
    </Modal>
  );
}
