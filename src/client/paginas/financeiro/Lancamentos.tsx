import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, HandCoins, Inbox, Plus, Printer, Search, Users } from 'lucide-react';
import { avisar } from '../../componentes/Toast';
import { api, ErroApi } from '../../api';
import { useEu } from '../../App';
import { centavosParaTexto, dinheiro, lerDinheiro } from '../../formato';
import { dataBR, Modal } from '../../componentes/Modal';

type Tipo = 'receber' | 'pagar';

export interface Lancamento {
  id: number;
  tipo: Tipo;
  descricao: string;
  cliente_id: number | null;
  cliente_nome: string | null;
  fornecedor_id: number | null;
  fornecedor_nome: string | null;
  funcionario_id?: number | null;
  funcionario_nome?: string | null;
  natureza_pessoal?: string | null;
  pedido_id: number | null;
  pedido_numero: string | null;
  parcela_pedido_id: number | null;
  categoria_id: number | null;
  categoria_codigo: string | null;
  categoria_nome: string | null;
  centro_custo_id: number | null;
  centro_nome: string | null;
  conta_bancaria_id: number | null;
  valor_centavos: number;
  pago_centavos: number;
  saldo_centavos: number;
  juros_centavos: number;
  desconto_centavos: number;
  vencimento: string | null;
  competencia: string;
  documento: string | null;
  parcela: string | null;
  observacoes: string | null;
  situacao: 'aberto' | 'parcial' | 'pago' | 'cancelado';
  motivo_cancelamento: string | null;
  ultima_baixa: string | null;
}

interface Baixa {
  id: number;
  data: string;
  valor_centavos: number;
  juros_centavos: number;
  desconto_centavos: number;
  conta_nome: string;
  forma: string;
  observacao: string | null;
  estornado: number;
  motivo_estorno: string | null;
  usuario_nome: string | null;
}

type Opcao = { id: number; nome: string; codigo?: string; tipo?: string };

export const FORMAS: Record<string, string> = {
  pix: 'PIX',
  boleto: 'Boleto',
  transferencia: 'Transferência',
  dinheiro: 'Dinheiro',
  cartao_credito: 'Cartão de crédito',
  cartao_debito: 'Cartão de débito',
  cheque: 'Cheque',
  outro: 'Outro',
};

const SITUACOES = [
  { valor: 'abertos', rotulo: 'Em aberto' },
  { valor: 'vencidos', rotulo: 'Vencidos' },
  { valor: 'pagos', rotulo: 'Pagos' },
  { valor: 'cancelados', rotulo: 'Cancelados' },
  { valor: 'todos', rotulo: 'Todos' },
];

const hojeLocal = () => new Date().toLocaleDateString('en-CA');

function useOpcoes() {
  const [o, setO] = useState<{ categorias: Opcao[]; centros: Opcao[]; contas: Opcao[]; clientes: Opcao[]; fornecedores: Opcao[]; pedidos: Opcao[]; funcionarios: Opcao[] }>({
    categorias: [], centros: [], contas: [], clientes: [], fornecedores: [], pedidos: [], funcionarios: [],
  });
  useEffect(() => {
    Promise.all([
      api.get<Opcao[]>('/financeiro/categorias?situacao=ativos'),
      api.get<Opcao[]>('/financeiro/centros?situacao=ativos'),
      api.get<Opcao[]>('/financeiro/contas?situacao=ativos'),
      api.get<Opcao[]>('/cadastros/clientes?situacao=ativos&limite=1000'),
      api.get<Opcao[]>('/cadastros/fornecedores?situacao=ativos&limite=1000'),
      api.get<any[]>('/pedidos').catch(() => []),
      api.get<Opcao[]>('/funcionarios?situacao=ativos').catch(() => []),
    ]).then(([categorias, centros, contas, clientes, fornecedores, pedidos, funcionarios]) =>
      setO({ categorias, centros, contas, clientes, fornecedores, funcionarios, pedidos: pedidos.map((p) => ({ id: p.id, nome: `${p.numero} · ${p.cliente_nome}${p.obra_nome ? ' · ' + p.obra_nome : ''}` })) }),
    );
  }, []);
  return o;
}

type Novo = 'pagar' | 'receber' | 'vale';

export function Lancamentos({ tipo: tipoRota }: { tipo?: Tipo }) {
  const eu = useEu();
  const podeEscrever = eu.permissoes.financeiro === 'escrita';
  const [tipo, setTipo] = useState<Tipo | 'todos'>(tipoRota ?? 'todos');
  const receber = tipo === 'receber';
  const [novoTipo, setNovoTipo] = useState<Novo>('pagar');
  const [funcInicial, setFuncInicial] = useState('');
  const [situacao, setSituacao] = useState('abertos');
  const [busca, setBusca] = useState('');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [dados, setDados] = useState<{ hoje: string; lancamentos: Lancamento[]; total_valor: number; total_saldo: number } | null>(null);
  const [aberto, setAberto] = useState<Lancamento | 'novo' | null>(null);
  const [baixar, setBaixar] = useState<Lancamento | null>(null);
  const opcoes = useOpcoes();
  const [params, setParams] = useSearchParams();
  const [pedidoInicial, setPedidoInicial] = useState<string>('');
  useEffect(() => {
    if (params.get('tipo') && ['receber', 'pagar', 'todos'].includes(params.get('tipo')!)) setTipo(params.get('tipo') as Tipo);
    if (params.get('novo') && podeEscrever) {
      setPedidoInicial(params.get('pedido') ?? '');
      const n = params.get('novo');
      setNovoTipo(n === 'vale' || n === 'receber' ? n : tipoRota === 'receber' ? 'receber' : 'pagar');
      setFuncInicial(params.get('funcionario') ?? '');
      setAberto('novo');
      setParams({}, { replace: true });
    } else if (params.get('abrir')) {
      const id = Number(params.get('abrir'));
      api.get<Lancamento>(`/financeiro/lancamentos/${id}`).then(setAberto).catch(() => {});
      setParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const carregar = () => {
    const q = new URLSearchParams({ tipo, situacao, ...(busca ? { busca } : {}), ...(de ? { de } : {}), ...(ate ? { ate } : {}) });
    return api.get<typeof dados>(`/financeiro/lancamentos?${q}`).then(setDados);
  };
  useEffect(() => {
    const t = setTimeout(carregar, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipo, situacao, busca, de, ate]);

  const hoje = dados?.hoje ?? hojeLocal();
  const pessoa = (l: Lancamento) => l.funcionario_nome ?? (l.tipo === 'receber' ? l.cliente_nome : l.fornecedor_nome);
  const novo = (t: Novo) => { setNovoTipo(t); setFuncInicial(''); setPedidoInicial(''); setAberto('novo'); };

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>Lançamentos</h1>
          <p className="sub">Contas a pagar, a receber e vales de funcionários. As parcelas dos pedidos entram aqui sozinhas na aprovação.</p>
        </div>
        <div className="acoes">
          <Link className="botao secundario" to={`/financeiro/relatorio?${new URLSearchParams({ tipo: tipo === 'todos' ? 'pagar' : tipo, situacao: situacao === 'cancelados' ? 'todos' : situacao, ...(de ? { de } : {}), ...(ate ? { ate } : {}) })}`}>
            <Printer size={16} /> Relatório / PDF
          </Link>
          <Link className="botao secundario" to={`/financeiro/relatorio-pessoa?pessoa=${receber ? 'cliente' : 'fornecedor'}&tipo=${tipo}`}>
            <Users size={16} /> Por pessoa
          </Link>
          {podeEscrever && <button onClick={() => novo(tipo === 'receber' ? 'receber' : 'pagar')}><Plus size={16} /> Novo lançamento</button>}
        </div>
      </div>

      <div className="abas abas-tipo">
        {([['todos', 'Tudo'], ['receber', 'A receber'], ['pagar', 'A pagar']] as const).map(([v, r]) => (
          <button key={v} className={tipo === v ? 'ativa' : ''} onClick={() => setTipo(v)}>
            {v === 'receber' ? <ArrowDownLeft size={15} /> : v === 'pagar' ? <ArrowUpRight size={15} /> : null} {r}
          </button>
        ))}
      </div>

      <div className="barra-ferramentas">
        <div className="abas">
          {SITUACOES.map((s) => (
            <button key={s.valor} className={situacao === s.valor ? 'ativa' : ''} onClick={() => setSituacao(s.valor)}>{s.rotulo}</button>
          ))}
        </div>
        <div className="campo-icone">
          <Search size={16} />
          <input type="search" placeholder="Buscar descrição, pessoa ou documento…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <label className="filtro-data">{situacao === 'pagos' ? 'Pago de' : 'Vence de'}<input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label className="filtro-data">até<input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
      </div>

      {!dados ? (
        <div className="cartao vazio">Carregando…</div>
      ) : dados.lancamentos.length === 0 ? (
        <div className="cartao estado-vazio">
          {receber ? <ArrowDownLeft size={32} /> : <ArrowUpRight size={32} />}
          <strong>{situacao === 'abertos' ? 'Nada em aberto' : 'Nada por aqui'}</strong>
          {situacao === 'abertos' ? 'Nenhuma conta pendente.' : 'Nenhum lançamento com esses filtros.'}
        </div>
      ) : (
        <>
          <table className="tabela clicavel lancamentos">
            <thead>
              <tr>
                <th>Vencimento</th>
                <th>Descrição</th>
                <th>Categoria</th>
                <th className="direita">Valor</th>
                <th className="direita">{situacao === 'pagos' ? 'Pago' : 'Em aberto'}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {dados.lancamentos.map((l) => {
                const vencido = ['aberto', 'parcial'].includes(l.situacao) && l.vencimento && l.vencimento < hoje;
                const venceHoje = ['aberto', 'parcial'].includes(l.situacao) && l.vencimento === hoje;
                return (
                  <tr key={l.id} className={l.situacao === 'cancelado' ? 'inativo' : ''} onClick={() => setAberto(l)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setAberto(l)}>
                    <td className={vencido ? 'texto-erro' : venceHoje ? 'texto-alerta' : ''}>
                      {l.vencimento ? dataBR(l.vencimento) : <span className="suave">Aguardando etapa</span>}
                      {vencido && <small className="linha2">vencido</small>}
                      {venceHoje && <small className="linha2">hoje</small>}
                    </td>
                    <td>
                      <span className={`marca-tipo ${l.tipo}`} title={l.tipo === 'receber' ? 'A receber' : 'A pagar'}>{l.tipo === 'receber' ? <ArrowDownLeft size={13} /> : <ArrowUpRight size={13} />}</span>
                      <strong>{l.descricao}</strong>
                      <small className="linha2">
                        {[pessoa(l), l.pedido_numero && `Pedido ${l.pedido_numero}`, l.parcela, l.documento && `Doc. ${l.documento}`].filter(Boolean).join(' · ')}
                      </small>
                    </td>
                    <td className="suave">{l.categoria_nome ?? '—'}{l.centro_nome && <small className="linha2">{l.centro_nome}</small>}</td>
                    <td className="direita">{dinheiro(l.valor_centavos)}</td>
                    <td className="direita">
                      <strong>{dinheiro(situacao === 'pagos' ? l.pago_centavos : l.saldo_centavos)}</strong>
                      {l.situacao === 'parcial' && <small className="linha2">parcial</small>}
                      {l.situacao === 'cancelado' && <small className="linha2">cancelado</small>}
                    </td>
                    <td className="direita">
                      {podeEscrever && ['aberto', 'parcial'].includes(l.situacao) && (
                        <button className="secundario pequeno-botao" onClick={(e) => { e.stopPropagation(); setBaixar(l); }}>
                          {l.tipo === 'receber' ? 'Receber' : 'Pagar'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="rodape-lista totais-rodape">
            <span>{dados.lancamentos.length} lançamentos</span>
            <span>Total: <strong>{dinheiro(dados.total_valor)}</strong></span>
            {situacao !== 'pagos' && <span>Em aberto: <strong>{dinheiro(dados.total_saldo)}</strong></span>}
          </div>
        </>
      )}

      {aberto && (
        <LancamentoModal
          tipo={aberto === 'novo' ? novoTipo : aberto.tipo}
          funcionarioInicial={funcInicial}
          id={aberto === 'novo' ? null : aberto.id}
          pedidoInicial={aberto === 'novo' ? pedidoInicial : ''}
          opcoes={opcoes}
          podeEscrever={podeEscrever}
          aoFechar={() => setAberto(null)}
          aoMudar={() => { setAberto(null); carregar(); }}
          aoBaixar={(l) => { setAberto(null); setBaixar(l); }}
        />
      )}
      {baixar && <BaixaModal lancamento={baixar} contas={opcoes.contas} aoFechar={() => setBaixar(null)} aoSalvar={() => { setBaixar(null); carregar(); }} />}
    </>
  );
}

function LancamentoModal(p: {
  tipo: Novo;
  funcionarioInicial?: string;
  id: number | null;
  pedidoInicial?: string;
  opcoes: ReturnType<typeof useOpcoes>;
  podeEscrever: boolean;
  aoFechar: () => void;
  aoMudar: () => void;
  aoBaixar: (l: Lancamento) => void;
}) {
  const [tipoNovo, setTipoNovo] = useState<Novo>(p.tipo);
  const vale = !p.id && tipoNovo === 'vale';
  const receber = tipoNovo === 'receber';
  const [l, setL] = useState<(Lancamento & { baixas: Baixa[] }) | null>(null);
  const [funcionario, setFuncionario] = useState(p.funcionarioInicial ?? '');
  // Pessoas cadastradas na hora, pelo "+ Novo" ao lado do campo.
  const [novasPessoas, setNovasPessoas] = useState<{ clientes: Opcao[]; fornecedores: Opcao[] }>({ clientes: [], fornecedores: [] });
  const [cadastrando, setCadastrando] = useState(false);
  const [f, setF] = useState({
    descricao: '', pessoa_id: '', pedido_id: p.pedidoInicial ?? '', categoria_id: '', centro_custo_id: '', conta_bancaria_id: '',
    valor: '', vencimento: hojeLocal(), competencia: '', documento: '', observacoes: '',
    repetir: 'nao', vezes: '2', intervalo: 'mensal', quitar: false, conta_quitar: '', forma: 'pix',
  });
  const [erro, setErro] = useState<string | null>(null);
  const [cancelar, setCancelar] = useState(false);
  const [estornar, setEstornar] = useState<Baixa | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    if (!p.id) return;
    api.get<Lancamento & { baixas: Baixa[] }>(`/financeiro/lancamentos/${p.id}`).then((x) => {
      setL(x);
      setTipoNovo(x.tipo);
      setF((f0) => ({
        ...f0,
        descricao: x.descricao,
        pessoa_id: String((receber ? x.cliente_id : x.fornecedor_id) ?? ''),
        pedido_id: String(x.pedido_id ?? ''),
        categoria_id: String(x.categoria_id ?? ''),
        centro_custo_id: String(x.centro_custo_id ?? ''),
        conta_bancaria_id: String(x.conta_bancaria_id ?? ''),
        valor: centavosParaTexto(x.valor_centavos),
        vencimento: x.vencimento ?? '',
        competencia: x.competencia ?? '',
        documento: x.documento ?? '',
        observacoes: x.observacoes ?? '',
      }));
    });
  }, [p.id]);

  const categorias = useMemo(() => p.opcoes.categorias.filter((c) => c.tipo === (receber ? 'receita' : 'despesa')), [p.opcoes.categorias, receber]);
  const editavel = p.podeEscrever && (!l || l.situacao !== 'cancelado');
  const num = (v: string) => (v ? Number(v) : null);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    const valor = lerDinheiro(f.valor);
    if (!valor || Number.isNaN(valor)) return setErro('Informe um valor válido.');
    if (!f.vencimento) return setErro('Informe o vencimento.');
    if (vale) {
      if (!funcionario) return setErro('Escolha o funcionário.');
      if (f.quitar && !f.conta_quitar) return setErro('Escolha a conta do pagamento.');
      try {
        await api.post(`/funcionarios/${funcionario}/pagamentos`, {
          natureza: 'adiantamento', valor_centavos: valor, vencimento: f.vencimento, competencia: f.vencimento.slice(0, 7), descricao: f.descricao || null,
          quitar: f.quitar ? { data: f.vencimento, conta_bancaria_id: Number(f.conta_quitar), forma: ['pix', 'transferencia', 'dinheiro'].includes(f.forma) ? f.forma : 'outro' } : null,
        });
        avisar('Vale lançado. Ele será descontado no fechamento do mês.');
        p.aoMudar();
      } catch (err) {
        setErro(err instanceof ErroApi ? [err.message, ...(err.detalhes?.map((d) => d.mensagem) ?? [])].join(' ') : 'Erro ao salvar.');
      }
      return;
    }
    const corpo: Record<string, unknown> = {
      tipo: tipoNovo,
      descricao: f.descricao,
      cliente_id: receber ? num(f.pessoa_id) : null,
      fornecedor_id: receber ? null : num(f.pessoa_id),
      pedido_id: num(f.pedido_id),
      categoria_id: num(f.categoria_id),
      centro_custo_id: num(f.centro_custo_id),
      conta_bancaria_id: num(f.conta_bancaria_id),
      valor_centavos: valor,
      vencimento: f.vencimento,
      competencia: f.competencia || null,
      documento: f.documento,
      observacoes: f.observacoes,
    };
    try {
      if (l) await api.put(`/financeiro/lancamentos/${l.id}`, corpo);
      else {
        if (f.repetir !== 'nao') corpo.repeticao = { modo: f.repetir, vezes: Number(f.vezes), intervalo: f.intervalo };
        if (f.quitar && f.repetir === 'nao') {
          if (!f.conta_quitar) return setErro('Escolha a conta do pagamento.');
          corpo.quitar = { data: f.vencimento, conta_bancaria_id: Number(f.conta_quitar), forma: f.forma };
        }
        await api.post('/financeiro/lancamentos', corpo);
      }
      avisar(l ? 'Lançamento atualizado.' : 'Lançamento criado.');
      p.aoMudar();
    } catch (err) {
      setErro(err instanceof ErroApi ? [err.message, ...(err.detalhes?.map((d) => d.mensagem) ?? [])].join(' ') : 'Erro ao salvar.');
    }
  }

  if (p.id && !l) return null;
  const titulo = l ? (receber ? 'Conta a receber' : 'Conta a pagar') : 'Novo lançamento';

  return (
    <Modal
      titulo={titulo}
      aoFechar={p.aoFechar}
      largo
      rodape={
        <>
          {l && p.podeEscrever && l.situacao !== 'cancelado' && l.pago_centavos === 0 && (
            <button type="button" className="secundario perigo" onClick={() => setCancelar(true)}>Cancelar lançamento</button>
          )}
          <span className="espaco" />
          {l && p.podeEscrever && ['aberto', 'parcial'].includes(l.situacao) && (
            <button type="button" className="secundario" onClick={() => p.aoBaixar(l)}>{receber ? 'Registrar recebimento' : 'Registrar pagamento'}</button>
          )}
          {editavel && <button type="submit" form="form-lanc">Salvar</button>}
        </>
      }
    >
      {erro && <div className="aviso erro">{erro}</div>}
      {l?.situacao === 'cancelado' && <div className="aviso erro">Cancelado: {l.motivo_cancelamento}</div>}
      {l?.parcela_pedido_id && (
        <div className="aviso">
          Parcela do <Link to={`/pedidos/${l.pedido_id}`}>pedido {l.pedido_numero}</Link>.
          {!l.vencimento && ' O vencimento é definido quando o pedido chegar à etapa combinada, ou você pode definir agora.'}
        </div>
      )}
      {!l && (
        <div className="segmentado tipo-lancamento">
          <button type="button" className={tipoNovo === 'pagar' ? 'ativa' : ''} onClick={() => { setTipoNovo('pagar'); setF({ ...f, categoria_id: '', pessoa_id: '' }); }}><ArrowUpRight size={15} /> Conta a pagar</button>
          <button type="button" className={tipoNovo === 'receber' ? 'ativa' : ''} onClick={() => { setTipoNovo('receber'); setF({ ...f, categoria_id: '', pessoa_id: '' }); }}><ArrowDownLeft size={15} /> Conta a receber</button>
          <button type="button" className={tipoNovo === 'vale' ? 'ativa' : ''} onClick={() => { setTipoNovo('vale'); setF({ ...f, quitar: true }); }}><HandCoins size={15} /> Vale de funcionário</button>
        </div>
      )}
      {l?.funcionario_nome && <div className="aviso info"><span>{l.natureza_pessoal === 'adiantamento' ? 'Vale' : 'Pagamento'} do funcionário <strong>{l.funcionario_nome}</strong>.</span></div>}
      {vale ? (
        <form id="form-lanc" onSubmit={salvar} className="grade-campos">
          <label className="campo inteira">
            <span>Funcionário <span className="obrig">*</span></span>
            <select value={funcionario} onChange={(e) => setFuncionario(e.target.value)} required autoFocus>
              <option value="">Escolha…</option>
              {p.opcoes.funcionarios.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
            </select>
            {!p.opcoes.funcionarios.length && <small>Cadastre os funcionários em <Link to="/funcionarios">Funcionários</Link>.</small>}
          </label>
          <label className="campo metade"><span>Valor (R$) <span className="obrig">*</span></span><input required value={f.valor} onChange={set('valor')} inputMode="decimal" placeholder="0,00" /></label>
          <label className="campo metade"><span>Data <span className="obrig">*</span></span><input type="date" required value={f.vencimento} onChange={set('vencimento')} /></label>
          <label className="campo inteira check"><input type="checkbox" checked={f.quitar} onChange={(e) => setF({ ...f, quitar: e.target.checked })} /><span>Já paguei</span></label>
          {f.quitar && (
            <>
              <label className="campo metade"><span>Saiu da conta</span><select value={f.conta_quitar} onChange={set('conta_quitar')}><option value="">Escolha…</option>{p.opcoes.contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
              <label className="campo metade"><span>Forma</span><select value={f.forma} onChange={set('forma')}><option value="pix">PIX</option><option value="transferencia">Transferência</option><option value="dinheiro">Dinheiro</option><option value="outro">Outro</option></select></label>
            </>
          )}
          <label className="campo inteira"><span>Observação (opcional)</span><input value={f.descricao} onChange={set('descricao')} maxLength={200} placeholder="Ex.: vale do dia 15" /></label>
          <p className="campo inteira suave pequeno">O vale vai para a DRE como salário e é descontado sozinho quando você fechar o mês em Funcionários.</p>
        </form>
      ) : (
      <form id="form-lanc" onSubmit={salvar}>
        <fieldset disabled={!editavel} className="grade-campos">
          <label className="campo inteira"><span>Descrição <span className="obrig">*</span></span><input required value={f.descricao} onChange={set('descricao')} maxLength={200} /></label>
          <div className="campo metade">
            <span className="rotulo-com-acao">
              {receber ? 'Cliente' : 'Fornecedor'}
              {editavel && !cadastrando && <button type="button" className="link-acao pequeno" onClick={() => setCadastrando(true)}>+ Novo</button>}
            </span>
            {cadastrando ? (
              <CadastroRapido
                tipo={receber ? 'cliente' : 'fornecedor'}
                aoCancelar={() => setCadastrando(false)}
                aoCriar={(o) => {
                  setNovasPessoas((n) => (receber ? { ...n, clientes: [...n.clientes, o] } : { ...n, fornecedores: [...n.fornecedores, o] }));
                  setF((f0) => ({ ...f0, pessoa_id: String(o.id) }));
                  setCadastrando(false);
                }}
              />
            ) : (
              <select value={f.pessoa_id} onChange={set('pessoa_id')} aria-label={receber ? 'Cliente' : 'Fornecedor'}>
                <option value="">—</option>
                {[...(receber ? p.opcoes.clientes : p.opcoes.fornecedores), ...(receber ? novasPessoas.clientes : novasPessoas.fornecedores)]
                  .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
                  .map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
              </select>
            )}
          </div>
          <label className="campo metade">
            <span>Pedido / obra</span>
            <select value={f.pedido_id} onChange={set('pedido_id')} disabled={!!l?.parcela_pedido_id}>
              <option value="">— (despesa geral da empresa)</option>
              {p.opcoes.pedidos.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
            </select>
          </label>
          <label className="campo metade">
            <span>Histórico (categoria) <span className="obrig">*</span></span>
            <select required value={f.categoria_id} onChange={set('categoria_id')}>
              <option value="">Escolha…</option>
              {categorias.map((c) => <option key={c.id} value={c.id}>{c.codigo} · {c.nome}</option>)}
            </select>
          </label>
          <label className="campo metade">
            <span>Centro de custo</span>
            <select value={f.centro_custo_id} onChange={set('centro_custo_id')}>
              <option value="">—</option>
              {p.opcoes.centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
          <label className="campo terco"><span>Valor (R$) <span className="obrig">*</span></span><input required value={f.valor} onChange={set('valor')} inputMode="decimal" disabled={!!l?.parcela_pedido_id} /></label>
          <label className="campo terco"><span>Vencimento <span className="obrig">*</span></span><input type="date" required value={f.vencimento} onChange={set('vencimento')} /></label>
          <label className="campo terco"><span>Competência</span><input type="date" value={f.competencia} onChange={set('competencia')} /><small>Mês em que entra na DRE. Vazio = vencimento.</small></label>
          <label className="campo terco"><span>Documento</span><input value={f.documento} onChange={set('documento')} maxLength={60} placeholder="Nº nota, boleto…" /></label>
          <label className="campo terco">
            <span>Conta prevista</span>
            <select value={f.conta_bancaria_id} onChange={set('conta_bancaria_id')}>
              <option value="">—</option>
              {p.opcoes.contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
          {!l && (
            <>
              <label className="campo terco">
                <span>Repetição</span>
                <select value={f.repetir} onChange={set('repetir')}>
                  <option value="nao">Lançamento único</option>
                  <option value="parcelar">Parcelar o valor</option>
                  <option value="repetir">Repetir (despesa fixa)</option>
                </select>
              </label>
              {f.repetir !== 'nao' && (
                <>
                  <label className="campo terco"><span>{f.repetir === 'parcelar' ? 'Nº de parcelas' : 'Quantas vezes'}</span><input value={f.vezes} onChange={set('vezes')} inputMode="numeric" /></label>
                  <label className="campo terco">
                    <span>Intervalo</span>
                    <select value={f.intervalo} onChange={set('intervalo')}>
                      <option value="mensal">Mensal</option>
                      <option value="quinzenal">Quinzenal</option>
                      <option value="semanal">Semanal</option>
                      <option value="anual">Anual</option>
                    </select>
                  </label>
                  <p className="campo inteira suave pequeno">
                    {f.repetir === 'parcelar' ? `O valor será dividido em ${f.vezes} parcelas.` : `Serão criados ${f.vezes} lançamentos com o valor cheio.`}
                  </p>
                </>
              )}
              {f.repetir === 'nao' && (
                <>
                  <label className="campo terco check">
                    <input type="checkbox" checked={f.quitar} onChange={(e) => setF({ ...f, quitar: e.target.checked })} />
                    <span>Já foi {receber ? 'recebido' : 'pago'}</span>
                  </label>
                  {f.quitar && (
                    <>
                      <label className="campo terco">
                        <span>Conta</span>
                        <select value={f.conta_quitar} onChange={set('conta_quitar')}>
                          <option value="">Escolha…</option>
                          {p.opcoes.contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                        </select>
                      </label>
                      <label className="campo terco">
                        <span>Forma</span>
                        <select value={f.forma} onChange={set('forma')}>
                          {Object.entries(FORMAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                      </label>
                    </>
                  )}
                </>
              )}
            </>
          )}
          <label className="campo inteira"><span>Observações</span><textarea rows={2} value={f.observacoes} onChange={set('observacoes')} maxLength={2000} /></label>
        </fieldset>
      </form>
      )}

      {l && l.baixas.length > 0 && (
        <section className="baixas">
          <h3>{receber ? 'Recebimentos' : 'Pagamentos'}</h3>
          <table className="tabela compacta">
            <tbody>
              {l.baixas.map((b) => (
                <tr key={b.id} className={b.estornado ? 'inativo' : ''}>
                  <td>{dataBR(b.data)}</td>
                  <td>{FORMAS[b.forma]} · {b.conta_nome}{b.estornado ? <small className="linha2">Estornado: {b.motivo_estorno}</small> : b.observacao && <small className="linha2">{b.observacao}</small>}</td>
                  <td className="direita">
                    {dinheiro(b.valor_centavos)}
                    {(b.juros_centavos > 0 || b.desconto_centavos > 0) && (
                      <small className="linha2">{b.juros_centavos > 0 && `+${dinheiro(b.juros_centavos)} juros `}{b.desconto_centavos > 0 && `−${dinheiro(b.desconto_centavos)} desc.`}</small>
                    )}
                  </td>
                  <td className="direita">{p.podeEscrever && !b.estornado && <button className="secundario pequeno-botao" onClick={() => setEstornar(b)}>Estornar</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="linha-total"><span>Saldo em aberto</span><strong>{dinheiro(l.saldo_centavos)}</strong></div>
        </section>
      )}

      {cancelar && l && (
        <MotivoModal
          titulo="Cancelar lançamento"
          aviso="O lançamento fica registrado como cancelado e sai das previsões."
          aoFechar={() => setCancelar(false)}
          aoConfirmar={async (motivo) => { await api.post(`/financeiro/lancamentos/${l.id}/cancelar`, { motivo }); p.aoMudar(); }}
        />
      )}
      {estornar && l && (
        <MotivoModal
          titulo="Estornar"
          aviso={`O ${receber ? 'recebimento' : 'pagamento'} de ${dinheiro(estornar.valor_centavos)} será desfeito e o saldo volta a ficar em aberto.`}
          aoFechar={() => setEstornar(null)}
          aoConfirmar={async (motivo) => { await api.post(`/financeiro/baixas/${estornar.id}/estornar`, { motivo }); p.aoMudar(); }}
        />
      )}
    </Modal>
  );
}

/** Cadastro rápido de cliente ou fornecedor sem sair do lançamento (o cadastro completo fica em Clientes e fornecedores). */
function CadastroRapido({ tipo, aoCancelar, aoCriar }: { tipo: 'cliente' | 'fornecedor'; aoCancelar: () => void; aoCriar: (o: Opcao) => void }) {
  const [v, setV] = useState({ nome: '', documento: '', telefone: '' });
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    setErro(null);
    if (v.nome.trim().length < 2) return setErro('Informe o nome.');
    const digitos = v.documento.replace(/\D/g, '');
    setSalvando(true);
    try {
      const r = await api.post<{ id: number; nome: string }>(`/cadastros/${tipo === 'cliente' ? 'clientes' : 'fornecedores'}`, {
        tipo_pessoa: digitos.length === 11 ? 'F' : 'J', nome: v.nome, documento: v.documento || null, telefone: v.telefone || null,
      });
      avisar(`${tipo === 'cliente' ? 'Cliente' : 'Fornecedor'} cadastrado.`);
      aoCriar({ id: r.id, nome: r.nome } as Opcao);
    } catch (err) {
      setErro(err instanceof ErroApi ? [err.message, ...(err.detalhes?.map((d) => d.mensagem) ?? [])].join(' ') : 'Erro ao cadastrar.');
      setSalvando(false);
    }
  }
  // Enter salva este mini cadastro, sem enviar o lançamento.
  const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); salvar(); } };
  return (
    <div className="cadastro-rapido">
      {erro && <div className="aviso erro">{erro}</div>}
      <input value={v.nome} onChange={(e) => setV({ ...v, nome: e.target.value })} onKeyDown={enter} placeholder={tipo === 'cliente' ? 'Nome do cliente' : 'Nome / razão social do fornecedor'} maxLength={200} autoFocus aria-label="Nome" />
      <div className="cr-linha">
        <input value={v.documento} onChange={(e) => setV({ ...v, documento: e.target.value })} onKeyDown={enter} placeholder="CPF ou CNPJ (opcional)" inputMode="numeric" maxLength={20} aria-label="CPF ou CNPJ" />
        <input value={v.telefone} onChange={(e) => setV({ ...v, telefone: e.target.value })} onKeyDown={enter} placeholder="Telefone (opcional)" inputMode="tel" maxLength={30} aria-label="Telefone" />
      </div>
      <div className="cr-acoes">
        <button type="button" className="pequeno-botao" onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Cadastrar'}</button>
        <button type="button" className="secundario pequeno-botao" onClick={aoCancelar}>Cancelar</button>
      </div>
    </div>
  );
}

export function MotivoModal(p: { titulo: string; aviso: string; aoFechar: () => void; aoConfirmar: (motivo: string) => Promise<void> }) {
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  return (
    <Modal
      titulo={p.titulo}
      aoFechar={p.aoFechar}
      rodape={
        <>
          <span className="espaco" />
          <button type="button" className="secundario" onClick={p.aoFechar}>Voltar</button>
          <button
            type="button"
            className="perigo-cheio"
            disabled={motivo.trim().length < 3}
            onClick={() => p.aoConfirmar(motivo).catch((e) => setErro(e instanceof ErroApi ? e.message : 'Erro.'))}
          >
            Confirmar
          </button>
        </>
      }
    >
      <p>{p.aviso}</p>
      {erro && <div className="aviso erro">{erro}</div>}
      <label className="campo"><span>Motivo <span className="obrig">*</span></span><textarea rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} /></label>
    </Modal>
  );
}

export function BaixaModal({ lancamento: l, contas, aoFechar, aoSalvar }: { lancamento: Lancamento; contas: Opcao[]; aoFechar: () => void; aoSalvar: () => void }) {
  const receber = l.tipo === 'receber';
  const [f, setF] = useState({
    data: hojeLocal(),
    valor: centavosParaTexto(l.saldo_centavos),
    juros: '',
    desconto: '',
    conta: String(l.conta_bancaria_id ?? contas[0]?.id ?? ''),
    forma: 'pix',
    observacao: '',
  });
  const [erro, setErro] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const valor = lerDinheiro(f.valor) ?? 0;
  const juros = lerDinheiro(f.juros) ?? 0;
  const desconto = lerDinheiro(f.desconto) ?? 0;
  const efetivo = (valor || 0) + (juros || 0) - (desconto || 0);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if ([valor, juros, desconto].some(Number.isNaN) || !valor) return setErro('Confira os valores.');
    try {
      await api.post(`/financeiro/lancamentos/${l.id}/baixas`, {
        data: f.data, valor_centavos: valor, juros_centavos: juros, desconto_centavos: desconto,
        conta_bancaria_id: Number(f.conta), forma: f.forma, observacao: f.observacao,
      });
      avisar(receber ? 'Recebimento registrado.' : 'Pagamento registrado.');
      aoSalvar();
    } catch (err) {
      setErro(err instanceof ErroApi ? [err.message, ...(err.detalhes?.map((d) => d.mensagem) ?? [])].join(' ') : 'Erro.');
    }
  }

  return (
    <Modal
      titulo={receber ? 'Registrar recebimento' : 'Registrar pagamento'}
      aoFechar={aoFechar}
      rodape={
        <>
          <span className="espaco" />
          <button type="button" className="secundario" onClick={aoFechar}>Cancelar</button>
          <button type="submit" form="form-baixa">Confirmar {dinheiro(Number.isNaN(efetivo) ? 0 : efetivo)}</button>
        </>
      }
    >
      <p><strong>{l.descricao}</strong><br /><span className="suave">Em aberto: {dinheiro(l.saldo_centavos)}{l.vencimento && ` · vence ${dataBR(l.vencimento)}`}</span></p>
      {erro && <div className="aviso erro">{erro}</div>}
      <form id="form-baixa" onSubmit={salvar} className="grade-campos">
        <label className="campo metade"><span>Data</span><input type="date" required value={f.data} onChange={set('data')} /></label>
        <label className="campo metade"><span>Valor da parcela quitado (R$)</span><input required value={f.valor} onChange={set('valor')} inputMode="decimal" /><small>Menor que o saldo = pagamento parcial.</small></label>
        <label className="campo metade"><span>Juros / multa (R$)</span><input value={f.juros} onChange={set('juros')} inputMode="decimal" placeholder="0,00" /></label>
        <label className="campo metade"><span>Desconto (R$)</span><input value={f.desconto} onChange={set('desconto')} inputMode="decimal" placeholder="0,00" /></label>
        <label className="campo metade">
          <span>Conta</span>
          <select required value={f.conta} onChange={set('conta')}>
            <option value="">Escolha…</option>
            {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
        <label className="campo metade">
          <span>Forma</span>
          <select value={f.forma} onChange={set('forma')}>
            {Object.entries(FORMAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="campo inteira"><span>Observação</span><input value={f.observacao} onChange={set('observacao')} maxLength={500} /></label>
      </form>
    </Modal>
  );
}

/** Abre um lançamento vindo da pesquisa global, na lista certa (pagar ou receber). */
export function AbrirLancamento() {
  const { id } = useParams();
  const [tipo, setTipo] = useState<Tipo | null>(null);
  useEffect(() => {
    api.get<Lancamento>(`/financeiro/lancamentos/${id}`).then((l) => setTipo(l.tipo)).catch(() => setTipo('pagar'));
  }, [id]);
  if (!tipo) return <div className="cartao vazio"><Inbox size={16} /> Abrindo…</div>;
  return <Navigate to={`/financeiro/lancamentos?abrir=${id}`} replace />;
}
