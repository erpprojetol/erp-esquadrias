import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Banknote, CalendarClock, Check, ClipboardList, HandCoins, Inbox, Pencil, Plus, Undo2, UserRound, X } from 'lucide-react';
import { api, ErroApi } from '../../api';
import { useEu } from '../../App';
import { centavosParaTexto, dinheiro, lerDinheiro } from '../../formato';
import { dataBR, Modal } from '../../componentes/Modal';
import { avisar } from '../../componentes/Toast';

interface Funcionario {
  id: number;
  nome: string;
  cpf: string | null;
  funcao: string | null;
  setor: 'producao' | 'administrativo';
  salario_centavos: number;
  admissao: string | null;
  pix: string | null;
  telefone: string | null;
  observacoes: string | null;
  ativo: number;
  adiantamentos_abertos_centavos?: number;
  adiantamentos_mes_centavos?: number;
}
interface Pagamento {
  id: number;
  descricao: string;
  natureza_pessoal: string;
  valor_centavos: number;
  pago_centavos: number;
  saldo_centavos: number;
  vencimento: string;
  competencia: string;
  situacao: string;
  cancelado: number;
  folha_id: number | null;
  ultima_baixa: string | null;
}
interface Conta { id: number; nome: string }

const NATUREZAS: Record<string, string> = {
  adiantamento: 'Vale', salario: 'Salário', fgts: 'FGTS', inss: 'INSS', decimo_terceiro: '13º salário', ferias: 'Férias',
  rescisao: 'Rescisão', beneficio: 'Benefício (VT, VR, plano)', bonus: 'Bônus / prêmio', outro: 'Outro pagamento',
};
const SETOR = { producao: 'Produção', administrativo: 'Escritório' };
const hoje = () => new Date().toLocaleDateString('en-CA');
const mesAtual = () => hoje().slice(0, 7);
const rotuloMes = (m: string) => {
  const [a, mm] = m.split('-');
  return `${['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][Number(mm) - 1]} de ${a}`;
};
const cpfFormatado = (c: string | null) => (c && c.length === 11 ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : c ?? '');
const erroDe = (e: unknown) => (e instanceof ErroApi ? [e.message, ...(e.detalhes?.map((d) => d.mensagem) ?? [])].join(' ') : 'Algo deu errado.');

// ---------------- Lista ----------------

export function Funcionarios() {
  const eu = useEu();
  const navegar = useNavigate();
  const podeEscrever = eu.permissoes.financeiro === 'escrita';
  const [verDesligados, setVerDesligados] = useState(false);
  const [lista, setLista] = useState<Funcionario[] | null>(null);
  const [form, setForm] = useState<Funcionario | 'novo' | null>(null);

  const carregar = () => api.get<Funcionario[]>(`/funcionarios?situacao=${verDesligados ? 'inativos' : 'ativos'}`).then(setLista);
  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verDesligados]);

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>Funcionários</h1>
          <p className="sub">Os vales são lançados em Financeiro → Lançamentos. No fim do mês, use “Fechar o mês” para lançar os salários e as guias.</p>
        </div>
        <div className="acoes">
          {podeEscrever && <button className="secundario" onClick={() => setForm('novo')}><Plus size={16} /> Novo funcionário</button>}
          <Link className="botao" to={`/funcionarios/folha?mes=${mesAtual()}`}><ClipboardList size={16} /> Fechar o mês</Link>
        </div>
      </div>

      {!lista ? (
        <div className="cartao vazio">Carregando…</div>
      ) : !lista.length ? (
        <div className="cartao estado-vazio">
          <UserRound size={32} />
          <strong>{verDesligados ? 'Nenhum funcionário desligado' : 'Nenhum funcionário cadastrado'}</strong>
          {!verDesligados && 'Cadastre só com o nome e o salário.'}
          {!verDesligados && podeEscrever && <div><button className="secundario" onClick={() => setForm('novo')}><Plus size={15} /> Novo funcionário</button></div>}
        </div>
      ) : (
        <div className="lista-func">
          {lista.map((f) => (
            <div key={f.id} className="cartao func-linha">
              <button className="func-nome" onClick={() => navegar(`/funcionarios/${f.id}`)}>
                <span className="avatar-func">{f.nome.split(' ').map((x) => x[0]).slice(0, 2).join('')}</span>
                <span><strong>{f.nome}</strong><small>{f.funcao || SETOR[f.setor]}</small></span>
              </button>
              <div className="func-num"><small>Salário</small><strong>{dinheiro(f.salario_centavos)}</strong></div>
              <div className="func-num"><small>Vales do mês</small><strong>{f.adiantamentos_mes_centavos ? dinheiro(f.adiantamentos_mes_centavos) : '—'}</strong></div>
              <div className="func-acoes">
                <button className="secundario" onClick={() => navegar(`/funcionarios/${f.id}`)}>Ver</button>
              </div>
            </div>
          ))}
        </div>
      )}
      <button className="link-acao suave" onClick={() => setVerDesligados(!verDesligados)} style={{ marginTop: '0.8rem' }}>
        {verDesligados ? '← Voltar para os ativos' : 'Ver funcionários desligados'}
      </button>

      {form && <FormFuncionario f={form === 'novo' ? null : form} aoFechar={() => setForm(null)} aoSalvar={() => { setForm(null); carregar(); }} />}
    </>
  );
}

// ---------------- Cadastro ----------------

function FormFuncionario({ f, aoFechar, aoSalvar }: { f: Funcionario | null; aoFechar: () => void; aoSalvar: (f: Funcionario) => void }) {
  const [v, setV] = useState({
    nome: f?.nome ?? '', cpf: cpfFormatado(f?.cpf ?? null), funcao: f?.funcao ?? '', setor: f?.setor ?? 'producao',
    salario: f ? centavosParaTexto(f.salario_centavos) : '', admissao: f?.admissao ?? '', pix: f?.pix ?? '', telefone: f?.telefone ?? '',
    observacoes: f?.observacoes ?? '', ativo: f ? f.ativo === 1 : true,
  });
  const [mais, setMais] = useState(!!(f && (f.funcao || f.admissao || f.pix || f.telefone || f.observacoes)));
  const [erro, setErro] = useState<string | null>(null);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const salario = lerDinheiro(v.salario || '0');
    if (salario == null || Number.isNaN(salario)) return setErro('Confira o salário.');
    const corpo = {
      nome: v.nome, cpf: v.cpf || null, funcao: v.funcao, setor: v.setor, salario_centavos: salario, admissao: v.admissao || null,
      pix: v.pix, telefone: v.telefone, observacoes: v.observacoes, ...(f ? { ativo: v.ativo } : {}),
    };
    try {
      const r = f ? await api.put<Funcionario>(`/funcionarios/${f.id}`, corpo) : await api.post<Funcionario>('/funcionarios', corpo);
      avisar(f ? 'Funcionário atualizado.' : 'Funcionário cadastrado.');
      aoSalvar(r);
    } catch (err) {
      setErro(erroDe(err));
    }
  }

  return (
    <Modal titulo={f ? `Editar ${f.nome}` : 'Novo funcionário'} aoFechar={aoFechar} rodape={<><span className="espaco" /><button className="secundario" onClick={aoFechar}>Cancelar</button><button form="form-func">Salvar</button></>}>
      <form id="form-func" className="grade-campos" onSubmit={salvar}>
        {erro && <div className="aviso erro inteira">{erro}</div>}
        <label className="campo inteira"><span>Nome *</span><input value={v.nome} onChange={set('nome')} required maxLength={120} autoFocus /></label>
        <label className="campo metade"><span>CPF</span><input value={v.cpf} onChange={set('cpf')} inputMode="numeric" placeholder="000.000.000-00" maxLength={14} /></label>
        <label className="campo metade"><span>Salário (R$)</span><input value={v.salario} onChange={set('salario')} inputMode="decimal" placeholder="0,00" /></label>
        <div className="campo inteira">
          <span>Trabalha na</span>
          <div className="segmentado">
            <button type="button" className={v.setor === 'producao' ? 'ativa' : ''} onClick={() => setV({ ...v, setor: 'producao' })}>Fábrica / obra</button>
            <button type="button" className={v.setor === 'administrativo' ? 'ativa' : ''} onClick={() => setV({ ...v, setor: 'administrativo' })}>Escritório</button>
          </div>
        </div>
        {!mais ? (
          <button type="button" className="link-acao inteira" onClick={() => setMais(true)}>+ Mais dados (função, PIX, telefone…)</button>
        ) : (
          <>
            <label className="campo metade"><span>Função</span><input value={v.funcao} onChange={set('funcao')} placeholder="Serralheiro, instalador…" maxLength={80} /></label>
            <label className="campo metade"><span>Admissão</span><input type="date" value={v.admissao} onChange={set('admissao')} /></label>
            <label className="campo metade"><span>Chave PIX</span><input value={v.pix} onChange={set('pix')} maxLength={120} /></label>
            <label className="campo metade"><span>Telefone</span><input value={v.telefone} onChange={set('telefone')} inputMode="tel" maxLength={30} /></label>
            <label className="campo inteira"><span>Observações</span><textarea value={v.observacoes} onChange={set('observacoes')} rows={2} maxLength={1000} /></label>
          </>
        )}
        {f && <label className="check-inline inteira"><input type="checkbox" checked={!v.ativo} onChange={(e) => setV({ ...v, ativo: !e.target.checked })} /> Desligado (saiu da empresa)</label>}
      </form>
    </Modal>
  );
}

// ---------------- Adiantamento / outros pagamentos ----------------

function NovoPagamento({ f, natureza: inicial, aoFechar, aoSalvar }: { f: Funcionario; natureza: string; aoFechar: () => void; aoSalvar: () => void }) {
  const [contas, setContas] = useState<Conta[]>([]);
  const vale = inicial === 'adiantamento';
  const [v, setV] = useState({ natureza: inicial, valor: '', data: hoje(), descricao: '', pago: vale, conta: '', forma: 'pix' });
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    api.get<Conta[]>('/financeiro/contas?situacao=ativos').then((c) => { setContas(c); setV((x) => ({ ...x, conta: x.conta || String(c[0]?.id ?? '') })); });
  }, []);
  async function salvar(e: FormEvent) {
    e.preventDefault();
    const valor = lerDinheiro(v.valor);
    if (!valor || Number.isNaN(valor)) return setErro('Informe o valor.');
    try {
      await api.post(`/funcionarios/${f.id}/pagamentos`, {
        natureza: v.natureza, valor_centavos: valor, vencimento: v.data, competencia: v.data.slice(0, 7), descricao: v.descricao || null,
        quitar: v.pago && v.conta ? { data: v.data, conta_bancaria_id: Number(v.conta), forma: v.forma } : null,
      });
      avisar(vale ? `Vale de ${dinheiro(valor)} lançado para ${f.nome.split(' ')[0]}.` : 'Pagamento lançado.');
      aoSalvar();
    } catch (err) {
      setErro(erroDe(err));
    }
  }
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  return (
    <Modal titulo={vale ? `Vale para ${f.nome}` : `Outro pagamento · ${f.nome}`} aoFechar={aoFechar} rodape={<><span className="espaco" /><button className="secundario" onClick={aoFechar}>Cancelar</button><button form="form-pag"><Check size={15} /> Lançar</button></>}>
      <form id="form-pag" className="grade-campos" onSubmit={salvar}>
        {erro && <div className="aviso erro inteira">{erro}</div>}
        {!vale && (
          <label className="campo inteira">
            <span>O que é</span>
            <select value={v.natureza} onChange={set('natureza')}>
              {['decimo_terceiro', 'ferias', 'rescisao', 'beneficio', 'bonus', 'outro'].map((n) => <option key={n} value={n}>{NATUREZAS[n]}</option>)}
            </select>
          </label>
        )}
        <label className="campo metade"><span>Valor (R$)</span><input value={v.valor} onChange={set('valor')} inputMode="decimal" placeholder="0,00" autoFocus className="valor-grande" /></label>
        <label className="campo metade"><span>Data</span><input type="date" value={v.data} onChange={set('data')} /></label>
        <label className="check-inline inteira"><input type="checkbox" checked={v.pago} onChange={(e) => setV({ ...v, pago: e.target.checked })} /> Já paguei</label>
        {v.pago && contas.length > 1 && (
          <label className="campo inteira"><span>Saiu da conta</span><select value={v.conta} onChange={set('conta')}>{contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        )}
        {vale && <small className="suave inteira">O vale é descontado sozinho quando você fechar o mês de {rotuloMes(v.data.slice(0, 7))}.</small>}
        {f.pix && <small className="suave inteira">PIX: <b>{f.pix}</b></small>}
      </form>
    </Modal>
  );
}

function QuitarModal({ p, aoFechar, aoSalvar }: { p: Pagamento; aoFechar: () => void; aoSalvar: () => void }) {
  const [contas, setContas] = useState<Conta[]>([]);
  const [v, setV] = useState({ data: hoje(), conta: '', forma: 'pix', valor: centavosParaTexto(p.saldo_centavos) });
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    api.get<Conta[]>('/financeiro/contas?situacao=ativos').then((c) => { setContas(c); setV((x) => ({ ...x, conta: String(c[0]?.id ?? '') })); });
  }, []);
  async function salvar() {
    const valor = lerDinheiro(v.valor);
    if (!valor || Number.isNaN(valor)) return setErro('Informe o valor.');
    try {
      await api.post(`/financeiro/lancamentos/${p.id}/baixas`, { data: v.data, valor_centavos: valor, conta_bancaria_id: Number(v.conta), forma: v.forma });
      avisar('Pagamento registrado.');
      aoSalvar();
    } catch (err) {
      setErro(erroDe(err));
    }
  }
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  return (
    <Modal titulo={`Quitar · ${p.descricao}`} aoFechar={aoFechar} rodape={<><span className="espaco" /><button className="secundario" onClick={aoFechar}>Cancelar</button><button onClick={salvar}><Check size={15} /> Quitar</button></>}>
      {erro && <div className="aviso erro">{erro}</div>}
      <div className="grade-campos">
        <label className="campo metade"><span>Data do pagamento</span><input type="date" value={v.data} onChange={set('data')} /></label>
        <label className="campo metade"><span>Valor (R$)</span><input value={v.valor} onChange={set('valor')} inputMode="decimal" /></label>
        <label className="campo metade"><span>Saiu da conta</span><select value={v.conta} onChange={set('conta')}>{contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        <label className="campo metade"><span>Forma</span><select value={v.forma} onChange={set('forma')}><option value="pix">PIX</option><option value="transferencia">Transferência</option><option value="dinheiro">Dinheiro</option><option value="boleto">Boleto / guia</option><option value="outro">Outro</option></select></label>
      </div>
    </Modal>
  );
}

// ---------------- Ficha do funcionário ----------------

export function FuncionarioDetalhe() {
  const { id } = useParams();
  const eu = useEu();
  const podeEscrever = eu.permissoes.financeiro === 'escrita';
  const [f, setF] = useState<(Funcionario & { pagamentos: Pagamento[] }) | null>(null);
  const [editar, setEditar] = useState(false);
  const [novo, setNovo] = useState<string | null>(null);
  const [quitar, setQuitar] = useState<Pagamento | null>(null);
  const [mudandoVenc, setMudandoVenc] = useState<number | null>(null);
  const [filtro, setFiltro] = useState<'abertos' | 'todos'>('todos');

  const carregar = () => api.get<typeof f>(`/funcionarios/${id}`).then(setF);
  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function mudarVencimento(p: Pagamento, vencimento: string) {
    try {
      await api.patch(`/funcionarios/pagamentos/${p.id}/vencimento`, { vencimento });
      avisar('Vencimento alterado.');
      setMudandoVenc(null);
      carregar();
    } catch (err) {
      avisar(erroDe(err), 'erro');
    }
  }
  async function cancelar(p: Pagamento) {
    if (!confirm(`Cancelar "${p.descricao}" (${dinheiro(p.valor_centavos)})?`)) return;
    try {
      await api.post(`/financeiro/lancamentos/${p.id}/cancelar`, { motivo: 'Cancelado na ficha do funcionário' });
      avisar('Cancelado.');
      carregar();
    } catch (err) {
      avisar(erroDe(err), 'erro');
    }
  }

  if (!f) return <div className="cartao vazio">Carregando…</div>;
  const pagamentos = f.pagamentos.filter((p) => !p.cancelado && (filtro === 'todos' || p.saldo_centavos > 0));
  const abertos = f.pagamentos.filter((p) => !p.cancelado && p.saldo_centavos > 0);
  const valesAbertos = abertos.filter((p) => p.natureza_pessoal === 'adiantamento').reduce((s, p) => s + p.saldo_centavos, 0);

  return (
    <>
      <p className="trilha"><Link to="/funcionarios">Funcionários</Link> / {f.nome}</p>
      <div className="cabecalho-pagina">
        <div>
          <h1>{f.nome} {!f.ativo && <span className="situacao etapa-cancelado">Desligado</span>}</h1>
          <p className="sub">{[f.funcao, SETOR[f.setor], f.cpf && `CPF ${cpfFormatado(f.cpf)}`, f.admissao && `desde ${dataBR(f.admissao)}`].filter(Boolean).join(' · ')}</p>
        </div>
        {podeEscrever && (
          <div className="acoes">
            <button className="secundario" onClick={() => setEditar(true)}><Pencil size={15} /> Editar</button>
            {f.ativo === 1 && <Link className="botao" to={`/financeiro/lancamentos?novo=vale&funcionario=${f.id}`}><HandCoins size={15} /> Lançar vale</Link>}
          </div>
        )}
      </div>

      <div className="grade-kpi" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        <div className="cartao kpi"><span>Salário</span><strong>{dinheiro(f.salario_centavos)}</strong>{f.pix && <small>PIX: {f.pix}</small>}</div>
        <div className="cartao kpi"><span>Falta pagar</span><strong className={abertos.length ? 'texto-erro' : ''}>{dinheiro(abertos.reduce((s, p) => s + p.saldo_centavos, 0))}</strong><small>{valesAbertos ? `inclui ${dinheiro(valesAbertos)} de vales` : abertos.length ? `${abertos.length} pagamento(s)` : 'Tudo pago'}</small></div>
      </div>

      <section className="cartao">
        <div className="cartao-titulo">
          <h2>Pagamentos</h2>
          <div className="acoes-pequenas">
            {podeEscrever && <button className="link-acao" onClick={() => setNovo('decimo_terceiro')}><Banknote size={14} /> Outro pagamento (13º, férias…)</button>}
            <Link className="link-acao" to={`/financeiro/relatorio-pessoa?pessoa=funcionario&id=${f.id}`}><ClipboardList size={14} /> Imprimir</Link>
          </div>
          <div className="abas">
            <button className={filtro === 'todos' ? 'ativa' : ''} onClick={() => setFiltro('todos')}>Todos</button>
            <button className={filtro === 'abertos' ? 'ativa' : ''} onClick={() => setFiltro('abertos')}>Em aberto</button>
          </div>
        </div>
        {!pagamentos.length ? (
          <div className="estado-vazio" style={{ padding: '1.5rem' }}><Inbox size={28} /><strong>Nenhum pagamento</strong>Lance um vale ou feche o mês.</div>
        ) : (
          <table className="tabela compacta">
            <thead><tr><th>Vencimento</th><th>Descrição</th><th className="direita">Valor</th><th>Situação</th><th /></tr></thead>
            <tbody>
              {pagamentos.map((p) => {
                const aberto = p.saldo_centavos > 0;
                const atrasado = aberto && p.vencimento < hoje();
                return (
                  <tr key={p.id}>
                    <td>
                      {mudandoVenc === p.id ? (
                        <input type="date" defaultValue={p.vencimento} autoFocus onBlur={(e) => (e.target.value && e.target.value !== p.vencimento ? mudarVencimento(p, e.target.value) : setMudandoVenc(null))} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
                      ) : (
                        <>{dataBR(p.vencimento)}{podeEscrever && aberto && <button className="icone" onClick={() => setMudandoVenc(p.id)} aria-label="Alterar vencimento" title="Alterar vencimento"><CalendarClock size={14} /></button>}</>
                      )}
                    </td>
                    <td>{p.descricao}<small className="linha2">{NATUREZAS[p.natureza_pessoal] ?? ''}{p.natureza_pessoal === 'adiantamento' && (p.folha_id ? ' · já descontado do salário' : ` · será descontado do salário de ${p.competencia.slice(5, 7)}/${p.competencia.slice(0, 4)}`)}</small></td>
                    <td className="direita">{dinheiro(p.valor_centavos)}</td>
                    <td>
                      {!aberto ? <span className="situacao etapa-concluido">Pago{p.ultima_baixa ? ` em ${dataBR(p.ultima_baixa)}` : ''}</span> : atrasado ? <span className="texto-erro">Vencido</span> : p.pago_centavos ? 'Parcial' : 'A pagar'}
                    </td>
                    <td className="direita">
                      {podeEscrever && aberto && (
                        <>
                          <button className="pequeno-botao" onClick={() => setQuitar(p)}><Check size={14} /> Quitar</button>
                          {!p.pago_centavos && !(p.folha_id && p.natureza_pessoal !== 'adiantamento') && <button className="icone remover" onClick={() => cancelar(p)} aria-label="Cancelar" title="Cancelar"><X size={15} /></button>}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {editar && <FormFuncionario f={f} aoFechar={() => setEditar(false)} aoSalvar={() => { setEditar(false); carregar(); }} />}
      {novo && <NovoPagamento f={f} natureza={novo} aoFechar={() => setNovo(null)} aoSalvar={() => { setNovo(null); carregar(); }} />}
      {quitar && <QuitarModal p={quitar} aoFechar={() => setQuitar(null)} aoSalvar={() => { setQuitar(null); carregar(); }} />}
    </>
  );
}

// ---------------- Fechar o mês ----------------

interface ItemFolha {
  funcionario_id: number;
  nome: string;
  setor: 'producao' | 'administrativo';
  funcao: string | null;
  salario_centavos?: number;
  adiantamentos_centavos: number;
  bruto_centavos?: number;
  liquido_centavos?: number;
}

export function FolhaMes() {
  const eu = useEu();
  const podeEscrever = eu.permissoes.financeiro === 'escrita';
  const [params, setParams] = useSearchParams();
  const competencia = params.get('mes') ?? mesAtual();
  const [d, setD] = useState<{ fechada: boolean; itens: ItemFolha[]; vencimentos?: { salario: string; fgts: string; inss: string }; contas?: Pagamento[]; algum_pago?: boolean; folha?: { liquido_centavos: number; fgts_centavos: number; inss_centavos: number } } | null>(null);
  const [recebe, setRecebe] = useState<Record<number, string>>({});
  const [fora, setFora] = useState<Record<number, boolean>>({});
  const [fgts, setFgts] = useState('');
  const [inss, setInss] = useState('');
  const [dataSal, setDataSal] = useState('');
  const [dataGuia, setDataGuia] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const carregar = () =>
    api.get<NonNullable<typeof d>>(`/funcionarios/folha/${competencia}`).then((r) => {
      setD(r);
      setRecebe(Object.fromEntries(r.itens.map((i) => [i.funcionario_id, centavosParaTexto(Math.max(0, (i.salario_centavos ?? 0) - i.adiantamentos_centavos))])));
      setFora({});
      setFgts(centavosParaTexto(Math.round(r.itens.reduce((s, i) => s + (i.salario_centavos ?? 0), 0) * 0.08)));
      setInss('');
      if (r.vencimentos) { setDataSal(r.vencimentos.salario); setDataGuia(r.vencimentos.fgts); }
    });
  useEffect(() => {
    setD(null);
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [competencia]);

  const num = (s: string) => (s.trim() ? lerDinheiro(s) ?? NaN : 0);
  const ativos = (d?.itens ?? []).filter((i) => !fora[i.funcionario_id]);
  const totalSal = ativos.reduce((s, i) => s + (num(recebe[i.funcionario_id] ?? '') || 0), 0);
  const totalGuias = (num(fgts) || 0) + (num(inss) || 0);

  async function fechar() {
    setErro(null);
    const valores = ativos.map((i) => ({ i, v: num(recebe[i.funcionario_id] ?? '') }));
    if (valores.some((x) => Number.isNaN(x.v)) || Number.isNaN(num(fgts)) || Number.isNaN(num(inss))) return setErro('Confira os valores digitados.');
    if (!confirm(`Lançar ${dinheiro(totalSal + totalGuias)} no contas a pagar (salários de ${rotuloMes(competencia)} e guias)?`)) return;
    setEnviando(true);
    try {
      await api.post(`/funcionarios/folha/${competencia}`, {
        // O custo do mês = o que cada um recebe + os vales já pagos + as guias.
        itens: valores.map(({ i, v }) => ({ funcionario_id: i.funcionario_id, bruto_centavos: v + i.adiantamentos_centavos, inss_centavos: 0, outros_descontos_centavos: 0 })),
        fgts_centavos: num(fgts), inss_guia_centavos: num(inss),
        vencimento_salario: dataSal, vencimento_fgts: dataGuia, vencimento_inss: dataGuia,
      });
      avisar('Mês fechado. Salários e guias estão no contas a pagar.');
      carregar();
    } catch (err) {
      setErro(erroDe(err));
    } finally {
      setEnviando(false);
    }
  }
  async function reabrir() {
    if (!confirm('Reabrir o mês? Os salários e guias lançados serão apagados do contas a pagar (os vales continuam).')) return;
    try {
      await api.delete(`/funcionarios/folha/${competencia}`);
      avisar('Mês reaberto.');
      carregar();
    } catch (err) {
      avisar(erroDe(err), 'erro');
    }
  }
  const mudarMes = (delta: number) => {
    const [a, m] = competencia.split('-').map(Number);
    const dt = new Date(a, m - 1 + delta, 1);
    setParams({ mes: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}` }, { replace: true });
  };

  return (
    <>
      <p className="trilha"><Link to="/funcionarios">Funcionários</Link> / Fechar o mês</p>
      <div className="cabecalho-pagina">
        <div>
          <h1>Fechar o mês</h1>
          <p className="sub">Salários de <strong>{rotuloMes(competencia)}</strong>.</p>
        </div>
        <div className="acoes seletor-mes">
          <button className="secundario" onClick={() => mudarMes(-1)} aria-label="Mês anterior">←</button>
          <strong>{rotuloMes(competencia)}</strong>
          <button className="secundario" onClick={() => mudarMes(1)} aria-label="Próximo mês">→</button>
        </div>
      </div>
      {erro && <div className="aviso erro">{erro}</div>}

      {!d ? (
        <div className="cartao vazio">Carregando…</div>
      ) : d.fechada ? (
        <section className="cartao">
          <div className="aviso ok"><Check size={16} /><span>Este mês já foi fechado. Estes pagamentos estão no contas a pagar:</span></div>
          <table className="tabela compacta">
            <thead><tr><th>Pagar em</th><th>O quê</th><th className="direita">Valor</th><th>Situação</th></tr></thead>
            <tbody>
              {d.contas!.filter((c) => c.natureza_pessoal !== 'adiantamento').map((c) => (
                <tr key={c.id}>
                  <td>{dataBR(c.vencimento)}</td>
                  <td><Link to={`/financeiro/lancamento/${c.id}`}>{c.descricao}</Link></td>
                  <td className="direita">{dinheiro(c.valor_centavos)}</td>
                  <td>{c.saldo_centavos === 0 ? <span className="situacao etapa-concluido">Pago</span> : 'A pagar'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {podeEscrever && !d.algum_pago && <button className="link-acao" onClick={reabrir} style={{ marginTop: '0.8rem' }}><Undo2 size={14} /> Errei, quero reabrir o mês</button>}
        </section>
      ) : !d.itens.length ? (
        <div className="cartao estado-vazio"><UserRound size={32} /><strong>Nenhum funcionário ativo</strong><Link to="/funcionarios">Cadastre os funcionários</Link> primeiro.</div>
      ) : (
        <>
          <section className="cartao passo-mes">
            <h2><span className="num-passo">1</span> Quanto cada um vai receber</h2>
            <p className="suave pequeno">Já vem o salário menos os vales do mês. Se o contador mandou outro valor (valor líquido do recibo), é só trocar.</p>
            <div className="lista-recebe">
              {d.itens.map((i) => (
                <div key={i.funcionario_id} className={`recebe-linha ${fora[i.funcionario_id] ? 'fora' : ''}`}>
                  <div>
                    <strong>{i.nome}</strong>
                    <small className="suave">Salário {dinheiro(i.salario_centavos ?? 0)}{i.adiantamentos_centavos ? ` · vales ${dinheiro(i.adiantamentos_centavos)}` : ''}</small>
                  </div>
                  {fora[i.funcionario_id] ? (
                    <button className="link-acao" onClick={() => setFora({ ...fora, [i.funcionario_id]: false })}>incluir de novo</button>
                  ) : (
                    <>
                      <label className="campo-valor"><span>R$</span><input value={recebe[i.funcionario_id] ?? ''} onChange={(e) => setRecebe({ ...recebe, [i.funcionario_id]: e.target.value })} inputMode="decimal" aria-label={`Valor a pagar para ${i.nome}`} /></label>
                      <button className="icone remover" onClick={() => setFora({ ...fora, [i.funcionario_id]: true })} aria-label={`Não pagar ${i.nome} neste mês`} title="Não incluir neste mês"><X size={15} /></button>
                    </>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className="cartao passo-mes">
            <h2><span className="num-passo">2</span> Guias que o contador mandou</h2>
            <div className="grade-campos">
              <label className="campo metade"><span>FGTS (R$)</span><input value={fgts} onChange={(e) => setFgts(e.target.value)} inputMode="decimal" /><small>Já vem 8% dos salários. Troque pelo valor da guia.</small></label>
              <label className="campo metade"><span>INSS (R$)</span><input value={inss} onChange={(e) => setInss(e.target.value)} inputMode="decimal" placeholder="0,00" /><small>Valor da guia do INSS (DCTFWeb). Se não tiver, deixe em branco.</small></label>
            </div>
          </section>

          <section className="cartao passo-mes">
            <h2><span className="num-passo">3</span> Quando vai pagar</h2>
            <div className="grade-campos">
              <label className="campo metade"><span>Salários</span><input type="date" value={dataSal} onChange={(e) => setDataSal(e.target.value)} /><small>Sugestão: 5º dia útil.</small></label>
              <label className="campo metade"><span>Guias</span><input type="date" value={dataGuia} onChange={(e) => setDataGuia(e.target.value)} /><small>Normalmente dia 20.</small></label>
            </div>
          </section>

          <section className="cartao resumo-folha">
            <div><span>Salários</span><strong>{dinheiro(totalSal)}</strong></div>
            <div><span>Guias</span><strong>{dinheiro(totalGuias)}</strong></div>
            <div className="total"><span>Total a lançar</span><strong>{dinheiro(totalSal + totalGuias)}</strong></div>
            {podeEscrever && <button onClick={fechar} disabled={enviando || !ativos.length}><Check size={16} /> {enviando ? 'Lançando…' : 'Lançar no contas a pagar'}</button>}
          </section>
        </>
      )}
    </>
  );
}
