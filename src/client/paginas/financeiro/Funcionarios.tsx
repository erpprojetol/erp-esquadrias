import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Banknote, Trash2, CalendarClock, Check, ChevronLeft, ChevronRight, ClipboardList, FileUp, HandCoins, Inbox, Pencil, Plus, UserRound, X } from 'lucide-react';
import { lerPdfRecibos, normalizarNome, type LeituraRecibos } from '../../recibos';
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
  dia_pagamento: number | null;
  codigo_folha?: string | null;
  admissao: string | null;
  pix: string | null;
  telefone: string | null;
  observacoes: string | null;
  ativo: number;
  adiantamentos_abertos_centavos?: number;
  adiantamentos_mes_centavos?: number;
  salario_mes_centavos?: number | null;
  salario_mes_vencimento?: string | null;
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
  origem_pessoal?: string | null;
  funcionario_id?: number | null;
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
const mudarMes = (m: string, delta: number) => {
  const [a, mm] = m.split('-').map(Number);
  const dt = new Date(a, mm - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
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
          <p className="sub">O salário de cada um entra sozinho no contas a pagar todo mês, e os vales já abatem dele.</p>
        </div>
        <div className="acoes">
          {podeEscrever && <button className="secundario" onClick={() => setForm('novo')}><Plus size={16} /> Novo funcionário</button>}
          {podeEscrever && <Link className="botao" to="/funcionarios/importar"><FileUp size={16} /> Importar recibos do contador</Link>}
        </div>
      </div>

      {!verDesligados && <ResumoMes recarregar={lista} />}

      {!lista ? (
        <div className="cartao vazio">Carregando…</div>
      ) : !lista.length ? (
        <div className="cartao estado-vazio">
          <UserRound size={32} />
          <strong>{verDesligados ? 'Nenhum funcionário desligado' : 'Nenhum funcionário cadastrado'}</strong>
          {!verDesligados && 'Cadastre com o nome e o salário, ou importe o PDF de recibos que o contador manda.'}
          {!verDesligados && podeEscrever && <div className="acoes"><button className="secundario" onClick={() => setForm('novo')}><Plus size={15} /> Novo funcionário</button><Link className="botao" to="/funcionarios/importar"><FileUp size={15} /> Importar recibos</Link></div>}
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
              <div className="func-num"><small>{f.salario_mes_vencimento ? `A pagar em ${dataBR(f.salario_mes_vencimento).slice(0, 5)}` : 'A pagar'}</small><strong>{f.salario_mes_centavos != null ? dinheiro(f.salario_mes_centavos) : '—'}</strong></div>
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
    salario: f ? centavosParaTexto(f.salario_centavos) : '', dia: f?.dia_pagamento ? String(f.dia_pagamento) : '', admissao: f?.admissao ?? '', pix: f?.pix ?? '', telefone: f?.telefone ?? '',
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
      nome: v.nome, cpf: v.cpf || null, funcao: v.funcao, setor: v.setor, salario_centavos: salario, dia_pagamento: v.dia ? Number(v.dia) : null, admissao: v.admissao || null,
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
        <label className="campo inteira">
          <span>Dia do pagamento</span>
          <select value={v.dia} onChange={set('dia')}>
            <option value="">5º dia útil do mês seguinte</option>
            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>Todo dia {d} do mês seguinte</option>)}
          </select>
        </label>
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
        {vale && <small className="suave inteira">O vale abate sozinho do salário de {rotuloMes(v.data.slice(0, 7))}.</small>}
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
  const [excluir, setExcluir] = useState(false);
  const navegar = useNavigate();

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
            <button className="secundario perigo" onClick={() => setExcluir(true)}><Trash2 size={15} /> Excluir</button>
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
          <div className="estado-vazio" style={{ padding: '1.5rem' }}><Inbox size={28} /><strong>Nenhum pagamento</strong>O salário do mês aparece aqui sozinho.</div>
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
                    <td>{p.descricao}<small className="linha2">{NATUREZAS[p.natureza_pessoal] ?? ''}{p.natureza_pessoal === 'adiantamento' && ` · abate do salário de ${p.competencia.slice(5, 7)}/${p.competencia.slice(0, 4)}`}{p.natureza_pessoal === 'salario' && (p.origem_pessoal === 'recibo' ? ' · valor do recibo do contador' : p.origem_pessoal === 'automatico' ? ' · automático (salário − vales)' : '')}</small></td>
                    <td className="direita">{dinheiro(p.valor_centavos)}</td>
                    <td>
                      {!aberto ? <span className="situacao etapa-concluido">Pago{p.ultima_baixa ? ` em ${dataBR(p.ultima_baixa)}` : ''}</span> : atrasado ? <span className="texto-erro">Vencido</span> : p.pago_centavos ? 'Parcial' : 'A pagar'}
                    </td>
                    <td className="direita">
                      {podeEscrever && aberto && (
                        <>
                          <button className="pequeno-botao" onClick={() => setQuitar(p)}><Check size={14} /> Quitar</button>
                          {!p.pago_centavos && <button className="icone remover" onClick={() => cancelar(p)} aria-label="Cancelar" title="Cancelar"><X size={15} /></button>}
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
      {excluir && <ExcluirFuncionario f={f} aoFechar={() => setExcluir(false)} aoExcluir={() => navegar('/funcionarios')} />}
      {quitar && <QuitarModal p={quitar} aoFechar={() => setQuitar(null)} aoSalvar={() => { setQuitar(null); carregar(); }} />}
    </>
  );
}

// ---------------- Excluir funcionário ----------------

function ExcluirFuncionario({ f, aoFechar, aoExcluir }: { f: Funcionario; aoFechar: () => void; aoExcluir: () => void }) {
  const [d, setD] = useState<{ abertos: Pagamento[]; pagos: Pagamento[] } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    api.get<NonNullable<typeof d>>(`/funcionarios/${f.id}/exclusao`).then(setD).catch((e) => setErro(erroDe(e)));
  }, [f.id]);
  async function confirmar() {
    setEnviando(true);
    try {
      await api.delete(`/funcionarios/${f.id}`);
      avisar(`${f.nome} foi excluído.`);
      aoExcluir();
    } catch (e) {
      setErro(erroDe(e));
      setEnviando(false);
    }
  }
  const soma = (l: Pagamento[]) => dinheiro(l.reduce((s, p) => s + p.valor_centavos, 0));
  return (
    <Modal
      titulo={`Excluir ${f.nome}?`}
      aoFechar={aoFechar}
      rodape={<><span className="espaco" /><button className="secundario" onClick={aoFechar}>Cancelar</button><button className="perigo-cheio" onClick={confirmar} disabled={!d || enviando}><Trash2 size={15} /> {enviando ? 'Excluindo…' : 'Excluir funcionário'}</button></>}
    >
      {erro && <div className="aviso erro">{erro}</div>}
      {!d ? (
        <p className="suave">Carregando…</p>
      ) : (
        <>
          {!d.abertos.length && !d.pagos.length && <p>Ele não tem nenhum lançamento. O cadastro será apagado.</p>}
          {d.abertos.length > 0 && (
            <div className="aviso erro">
              <AlertTriangle size={16} />
              <div>
                <strong>{d.abertos.length} conta(s) em aberto serão apagadas junto ({soma(d.abertos)}):</strong>
                <ul className="lista-exclusao">{d.abertos.map((p) => <li key={p.id}>{p.descricao} · {dinheiro(p.valor_centavos)}{p.vencimento ? ` · vence ${dataBR(p.vencimento)}` : ''}</li>)}</ul>
              </div>
            </div>
          )}
          {d.pagos.length > 0 && (
            <div className="aviso info">
              <div>
                <strong>{d.pagos.length} pagamento(s) já feito(s) continuam no financeiro e na DRE ({soma(d.pagos)}).</strong>
                <ul className="lista-exclusao">{d.pagos.map((p) => <li key={p.id}>{p.descricao} · {dinheiro(p.valor_centavos)}</li>)}</ul>
                Eles ficam com o nome na descrição, só sem o vínculo com o cadastro.
              </div>
            </div>
          )}
          <p className="suave pequeno">Se ele só saiu da empresa, prefira <b>Editar → Desligado</b>: o histórico fica guardado e o salário para de ser lançado.</p>
        </>
      )}
    </Modal>
  );
}

// ---------------- Folha do mês (automática) ----------------

function ResumoMes({ recarregar }: { recarregar: unknown }) {
  const [mes, setMes] = useState(mesAtual());
  const [d, setD] = useState<{ contas: Pagamento[]; recibo: { criado_em: string } | null; sem_salario?: { id: number; nome: string; motivo: string }[]; erro_categorias?: string | null } | null>(null);
  useEffect(() => {
    api.get<NonNullable<typeof d>>(`/funcionarios/mes/${mes}`).then(setD).catch(() => setD(null));
  }, [mes, recarregar]);
  if (!d) return null;
  const soma = (n: string) => d.contas.filter((c) => c.natureza_pessoal === n).reduce((s, c) => s + c.valor_centavos, 0);
  const salarios = d.contas.filter((c) => c.natureza_pessoal === 'salario');
  const estimado = (n: string) => d.contas.some((c) => c.natureza_pessoal === n && c.origem_pessoal === 'automatico');
  const vencSal = salarios.map((c) => c.vencimento).sort()[0];
  const vencGuia = d.contas.find((c) => c.natureza_pessoal === 'fgts' || c.natureza_pessoal === 'inss')?.vencimento;
  const pagos = salarios.filter((c) => c.saldo_centavos === 0).length;
  const etiqueta = (n: string) => (soma(n) ? <span className={`etiqueta-folha ${estimado(n) ? 'estimado' : 'ok'}`}>{estimado(n) ? 'estimado' : 'confirmado'}</span> : null);

  return (
    <section className="cartao resumo-folha">
      <div className="resumo-folha-topo">
        <div className="seletor-mes">
          <button className="icone" onClick={() => setMes(mudarMes(mes, -1))} aria-label="Mês anterior"><ChevronLeft size={18} /></button>
          <h2>Folha de {rotuloMes(mes)}</h2>
          <button className="icone" onClick={() => setMes(mudarMes(mes, 1))} aria-label="Próximo mês" disabled={mes >= mesAtual()}><ChevronRight size={18} /></button>
        </div>
        {d.recibo ? (
          <span className="etiqueta-folha ok"><Check size={13} /> Folha conferida</span>
        ) : (
          <span className="etiqueta-folha estimado">Aguardando os recibos do contador</span>
        )}
      </div>
      <div className="resumo-folha-numeros">
        <div><small>Salários a pagar</small><strong>{dinheiro(soma('salario'))}</strong><small>{salarios.length ? `${salarios.length} funcionário(s)${vencSal ? ` · em ${dataBR(vencSal)}` : ''}${pagos ? ` · ${pagos} pago(s)` : ''}` : 'nenhum'}</small></div>
        <div><small>Vales já lançados</small><strong>{dinheiro(soma('adiantamento'))}</strong><small>já abatidos dos salários</small></div>
        <div><small>FGTS {etiqueta('fgts')}</small><strong>{dinheiro(soma('fgts'))}</strong><small>{vencGuia ? `vence ${dataBR(vencGuia)}` : '—'}</small></div>
        <div><small>INSS {etiqueta('inss')}</small><strong>{dinheiro(soma('inss'))}</strong><small>{vencGuia ? `vence ${dataBR(vencGuia)}` : '—'}</small></div>
      </div>
      {d.erro_categorias && <div className="aviso erro" style={{ marginTop: '0.8rem' }}><AlertTriangle size={15} /> <span>{d.erro_categorias} Sem elas o salário não é lançado nem entra na DRE.</span></div>}
      {!!d.sem_salario?.length && (
        <div className="aviso" style={{ marginTop: '0.8rem' }}>
          <AlertTriangle size={15} />
          <span>Sem salário lançado em {rotuloMes(mes)}: {d.sem_salario.map((f) => `${f.nome} (${f.motivo})`).join('; ')}.</span>
        </div>
      )}
      <p className="suave pequeno" style={{ margin: '0.6rem 0 0' }}>Os salários entram na DRE no mês deles (modo Competência), mesmo antes de pagar. No modo Caixa só aparecem depois de pagos.</p>
      {!d.recibo && (estimado('fgts') || estimado('inss') || salarios.some((c) => c.origem_pessoal === 'automatico')) && (
        <p className="suave pequeno" style={{ margin: '0.6rem 0 0' }}>
          Os valores saem do salário cadastrado. Quando o contador mandar o PDF dos recibos, <Link to={`/funcionarios/importar?mes=${mes}`}>importe aqui</Link> para acertar horas extras, faltas e as guias.
        </p>
      )}
    </section>
  );
}

// ---------------- Importar recibos do contador (PDF) ----------------

interface FuncImport {
  id: number;
  nome: string;
  codigo_folha: string | null;
  setor: 'producao' | 'administrativo';
  salario_centavos: number;
  ativo: number;
  vales_centavos: number;
  salario_pago_centavos: number;
}
interface Linha {
  escolha: string; // id do funcionário | 'novo' | 'ignorar'
  setor: 'producao' | 'administrativo';
  liquido: string;
}

const pareceEscritorio = (funcao: string | null) => !!funcao && /ADMIN|ESCRIT|FINANC|COMERC|VENDED|GERENTE|RECEP|SECRET|CONTAB|COMPRA/i.test(funcao);

function casar(nome: string, codigo: string | null, funcs: FuncImport[], usados: Set<number>): FuncImport | undefined {
  const livres = funcs.filter((f) => !usados.has(f.id));
  const n = normalizarNome(nome);
  const partes = n.split(' ');
  return (
    (codigo ? livres.find((f) => f.codigo_folha === codigo && normalizarNome(f.nome).split(' ')[0] === partes[0]) : undefined) ??
    livres.find((f) => normalizarNome(f.nome) === n) ??
    livres.find((f) => {
      const p = normalizarNome(f.nome).split(' ');
      return p.length > 1 && p[0] === partes[0] && p[p.length - 1] === partes[partes.length - 1];
    }) ??
    livres.find((f) => {
      const p = normalizarNome(f.nome).split(' ');
      return p.length === 1 && p[0] === partes[0] && livres.filter((x) => normalizarNome(x.nome).split(' ')[0] === partes[0]).length === 1;
    })
  );
}

export function ImportarRecibos() {
  const navegar = useNavigate();
  const [params] = useSearchParams();
  const [leitura, setLeitura] = useState<(LeituraRecibos & { paginas: number }) | null>(null);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [competencia, setCompetencia] = useState(params.get('mes') ?? mudarMes(mesAtual(), -1));
  const [base, setBase] = useState<{ funcionarios: FuncImport[]; importado: { criado_em: string } | null; vencimentos: { salario: string; guias: string } } | null>(null);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [fgts, setFgts] = useState('');
  const [inss, setInss] = useState('');
  const [somarConsignado, setSomarConsignado] = useState(true);
  const [importarProLabore, setImportarProLabore] = useState(true);
  const [vencSal, setVencSal] = useState('');
  const [vencGuias, setVencGuias] = useState('');
  const [atualizarSalario, setAtualizarSalario] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [feito, setFeito] = useState<{ avisos: string[]; total: number } | null>(null);

  async function carregarBase(comp: string, l: LeituraRecibos) {
    const b = await api.get<NonNullable<typeof base>>(`/funcionarios/recibos/${comp}`);
    setBase(b);
    setVencSal(b.vencimentos.salario);
    setVencGuias(b.vencimentos.guias);
    const usados = new Set<number>();
    setLinhas(
      l.funcionarios.map((r) => {
        const f = casar(r.nome, r.codigo, b.funcionarios, usados);
        if (f) usados.add(f.id);
        return { escolha: f ? String(f.id) : 'novo', setor: f?.setor ?? (r.pro_labore || pareceEscritorio(r.funcao) ? 'administrativo' : 'producao'), liquido: centavosParaTexto(r.liquido_centavos) };
      }),
    );
  }

  async function escolherArquivo(arquivo: File | undefined) {
    if (!arquivo) return;
    setErro(null);
    setLendo(true);
    try {
      if (!/\.pdf$/i.test(arquivo.name) && arquivo.type !== 'application/pdf') throw new Error('Escolha o arquivo em PDF.');
      const l = await lerPdfRecibos(arquivo);
      if (l.semTexto) throw new Error('Este PDF é uma imagem (escaneado), e não dá para ler os valores. Peça ao contador o PDF original gerado pelo sistema da folha.');
      if (!l.funcionarios.length) throw new Error('Não encontrei recibos de pagamento neste PDF. Ele precisa ser o “Recibo de Pagamento” (holerite) da folha mensal.');
      const comp = l.competencia ?? competencia;
      setCompetencia(comp);
      setLeitura(l);
      setFgts(centavosParaTexto(l.funcionarios.reduce((s, f) => s + f.fgts_centavos, 0)));
      setInss(centavosParaTexto(l.funcionarios.reduce((s, f) => s + f.inss_centavos, 0)));
      await carregarBase(comp, l);
    } catch (e) {
      setErro(e instanceof Error && !(e instanceof ErroApi) ? e.message : erroDe(e));
    } finally {
      setLendo(false);
    }
  }

  function alternarProLabore(sim: boolean) {
    if (!leitura) return;
    setImportarProLabore(sim);
    const novas = linhas.map((l, i) => (leitura.funcionarios[i].pro_labore ? { ...l, escolha: sim ? (l.escolha === 'ignorar' ? 'novo' : l.escolha) : 'ignorar' } : l));
    setLinhas(novas);
    const inclui = (i: number) => novas[i]?.escolha !== 'ignorar';
    setFgts(centavosParaTexto(leitura.funcionarios.reduce((s, f, i) => s + (inclui(i) ? f.fgts_centavos : 0), 0)));
    setInss(centavosParaTexto(leitura.funcionarios.reduce((s, f, i) => s + (inclui(i) ? f.inss_centavos : 0), 0)));
  }
  const temProLabore = !!leitura?.funcionarios.some((f) => f.pro_labore);
  const consignado = leitura?.funcionarios.reduce((s, f) => s + f.consignado_centavos, 0) ?? 0;
  const num = (t: string) => (t.trim() ? lerDinheiro(t) ?? NaN : 0);
  const totalLiquido = leitura ? leitura.funcionarios.reduce((s, _f, i) => s + (linhas[i]?.escolha !== 'ignorar' ? num(linhas[i]?.liquido ?? '') || 0 : 0), 0) : 0;
  const fgtsTotal = (num(fgts) || 0) + (somarConsignado ? consignado : 0);
  const setLinha = (i: number, v: Partial<Linha>) => setLinhas(linhas.map((l, j) => (j === i ? { ...l, ...v } : l)));
  const semRecibo = base && leitura ? base.funcionarios.filter((f) => f.ativo && !linhas.some((l) => l.escolha === String(f.id))) : [];

  async function lancar() {
    if (!leitura || !base) return;
    setErro(null);
    const itens = [];
    for (let i = 0; i < leitura.funcionarios.length; i++) {
      const r = leitura.funcionarios[i];
      const l = linhas[i];
      if (l.escolha === 'ignorar') continue;
      const liquido = num(l.liquido);
      if (Number.isNaN(liquido)) return setErro(`Confira o valor de ${r.nome}.`);
      itens.push({
        funcionario_id: l.escolha === 'novo' ? null : Number(l.escolha),
        novo: l.escolha === 'novo' ? { nome: nomeProprio(r.nome), funcao: r.funcao ? nomeProprio(r.funcao) : null, admissao: r.admissao, setor: l.setor } : null,
        codigo: r.codigo, salario_base_centavos: r.salario_base_centavos, bruto_centavos: r.bruto_centavos, liquido_centavos: liquido,
        inss_centavos: r.inss_centavos, vales_centavos: r.vales_centavos, fgts_centavos: r.fgts_centavos, pro_labore: r.pro_labore,
      });
    }
    if (!itens.length) return setErro('Nenhum funcionário marcado para lançar.');
    if (Number.isNaN(num(fgts)) || Number.isNaN(num(inss))) return setErro('Confira os valores das guias.');
    setEnviando(true);
    try {
      const r = await api.post<{ avisos: string[] }>(`/funcionarios/recibos/${competencia}`, {
        itens, fgts_centavos: fgtsTotal, inss_centavos: num(inss), vencimento_salario: vencSal, vencimento_guias: vencGuias, atualizar_salario: atualizarSalario,
      });
      setFeito({ avisos: r.avisos, total: totalLiquido + fgtsTotal + (num(inss) || 0) });
      avisar('Recibos importados.');
    } catch (e) {
      setErro(erroDe(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <p className="trilha"><Link to="/funcionarios">Funcionários</Link> / Importar recibos</p>
      <div className="cabecalho-pagina">
        <div>
          <h1>Importar recibos do contador</h1>
          <p className="sub">Envie o PDF de recibos de pagamento (holerites). O sistema lê o líquido de cada um e as guias, e acerta o contas a pagar.</p>
        </div>
      </div>
      {erro && <div className="aviso erro">{erro}</div>}

      {feito ? (
        <section className="cartao estado-vazio">
          <Check size={32} />
          <strong>Folha de {rotuloMes(competencia)} lançada</strong>
          {dinheiro(feito.total)} entre salários e guias estão no contas a pagar.
          {feito.avisos.map((a) => <div key={a} className="aviso" style={{ textAlign: 'left' }}><AlertTriangle size={15} /> <span>{a}</span></div>)}
          <div className="acoes">
            <Link className="botao secundario" to="/funcionarios">Voltar para funcionários</Link>
            <Link className="botao" to="/financeiro/lancamentos?tipo=pagar">Ver no contas a pagar</Link>
          </div>
        </section>
      ) : !leitura ? (
        <label className={`cartao zona-pdf ${lendo ? 'lendo' : ''}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); escolherArquivo(e.dataTransfer.files[0]); }}>
          <FileUp size={34} />
          <strong>{lendo ? 'Lendo o PDF…' : 'Escolha o PDF de recibos'}</strong>
          <span className="suave">ou arraste o arquivo para cá. O PDF é lido aqui no seu navegador e não é guardado.</span>
          <input type="file" accept="application/pdf,.pdf" onChange={(e) => escolherArquivo(e.target.files?.[0])} disabled={lendo} hidden />
        </label>
      ) : !base ? (
        <div className="cartao vazio">Carregando…</div>
      ) : (
        <>
          <section className="cartao">
            <div className="grade-campos">
              <div className="campo metade"><span>Empresa no recibo</span><strong>{leitura.empresa ?? '—'}</strong><small className="suave">{[leitura.cnpj && `CNPJ ${leitura.cnpj}`, leitura.tipo, `${leitura.funcionarios.length} recibo(s)`].filter(Boolean).join(' · ')}</small></div>
              <label className="campo metade">
                <span>Mês da folha</span>
                <input type="month" value={competencia} onChange={(e) => { if (e.target.value) { setCompetencia(e.target.value); carregarBase(e.target.value, leitura); } }} />
              </label>
            </div>
            {leitura.avisos.map((a) => <div key={a} className="aviso"><AlertTriangle size={15} /> <span>{a}</span></div>)}
            {base.importado && <div className="aviso"><AlertTriangle size={15} /> <span>Os recibos de {rotuloMes(competencia)} já foram importados em {dataBR(base.importado.criado_em.slice(0, 10))}. Importar de novo substitui os valores que ainda não foram pagos.</span></div>}
          </section>

          <section className="cartao">
            <h2>Funcionários</h2>
            {temProLabore && (
              <label className="check-inline opcao-prolabore">
                <input type="checkbox" checked={importarProLabore} onChange={(e) => alternarProLabore(e.target.checked)} />
                <span><strong>Importar pró-labore dos sócios</strong> ({leitura.funcionarios.filter((f) => f.pro_labore).map((f) => nomeProprio(f.nome)).join(', ')}). Desmarque se você lança o pró-labore de outro jeito; o INSS dele sai da guia também.</span>
              </label>
            )}
            <div className="lista-recibos">
              {leitura.funcionarios.map((r, i) => {
                const l = linhas[i];
                if (!l) return null;
                const f = base.funcionarios.find((x) => String(x.id) === l.escolha);
                const difVale = f && f.vales_centavos !== r.vales_centavos;
                return (
                  <div key={`${r.codigo}-${r.nome}`} className={`recibo-linha ${l.escolha === 'ignorar' ? 'fora' : ''}`}>
                    <div className="recibo-quem">
                      <strong>{nomeProprio(r.nome)} {r.pro_labore && <span className="etiqueta-folha estimado">pró-labore</span>}</strong>
                      <small className="suave">{[r.funcao && nomeProprio(r.funcao), `bruto ${dinheiro(r.bruto_centavos)}`, r.vales_centavos ? `vales ${dinheiro(r.vales_centavos)}` : null].filter(Boolean).join(' · ')}</small>
                      {difVale && <small className="texto-alerta"><AlertTriangle size={12} /> {f.vales_centavos ? `No sistema foram lançados ${dinheiro(f.vales_centavos)} de vales neste mês; no recibo, ${dinheiro(r.vales_centavos)}.` : `O recibo desconta ${dinheiro(r.vales_centavos)} de vales que não foram lançados aqui no sistema.`}</small>}
                      {f && f.salario_pago_centavos > 0 && <small className="texto-alerta"><AlertTriangle size={12} /> O salário deste mês já tem pagamento registrado e não será alterado.</small>}
                    </div>
                    <label className="campo recibo-escolha">
                      <span>No sistema</span>
                      <select value={l.escolha} onChange={(e) => { const nf = base.funcionarios.find((x) => String(x.id) === e.target.value); setLinha(i, { escolha: e.target.value, ...(nf ? { setor: nf.setor } : {}) }); }}>
                        <option value="novo">+ Cadastrar como novo</option>
                        {base.funcionarios.map((x) => <option key={x.id} value={x.id} disabled={linhas.some((o, j) => j !== i && o.escolha === String(x.id))}>{x.nome}{x.ativo ? '' : ' (desligado)'}</option>)}
                        <option value="ignorar">Não lançar</option>
                      </select>
                      {l.escolha === 'novo' && (
                        <select value={l.setor} onChange={(e) => setLinha(i, { setor: e.target.value as Linha['setor'] })} aria-label="Setor">
                          <option value="producao">Fábrica / obra</option>
                          <option value="administrativo">Escritório</option>
                        </select>
                      )}
                    </label>
                    {l.escolha !== 'ignorar' && (
                      <label className="campo recibo-valor">
                        <span>Líquido a pagar</span>
                        <span className="campo-valor"><span>R$</span><input value={l.liquido} onChange={(e) => setLinha(i, { liquido: e.target.value })} inputMode="decimal" aria-label={`Líquido de ${r.nome}`} /></span>
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
            {semRecibo.length > 0 && <p className="suave pequeno">Sem recibo neste PDF: {semRecibo.map((f) => f.nome).join(', ')}. O salário automático deles continua como está.</p>}
            <label className="check-inline"><input type="checkbox" checked={atualizarSalario} onChange={(e) => setAtualizarSalario(e.target.checked)} /> Atualizar o salário cadastrado com o “Salário Base” do recibo (vale para os próximos meses)</label>
          </section>

          <section className="cartao">
            <h2>Guias e datas</h2>
            <div className="grade-campos">
              <label className="campo metade"><span>FGTS (R$)</span><input value={fgts} onChange={(e) => setFgts(e.target.value)} inputMode="decimal" /><small>Soma do “F.G.T.S do Mês” dos recibos.</small></label>
              <label className="campo metade"><span>INSS (R$)</span><input value={inss} onChange={(e) => setInss(e.target.value)} inputMode="decimal" /><small>INSS descontado nos recibos. Se a guia do contador vier diferente, troque.</small></label>
              {consignado > 0 && (
                <label className="check-inline inteira"><input type="checkbox" checked={somarConsignado} onChange={(e) => setSomarConsignado(e.target.checked)} /> Somar {dinheiro(consignado)} de empréstimo consignado (Crédito do Trabalhador) descontado dos funcionários: ele é pago junto na guia do FGTS Digital</label>
              )}
              <label className="campo metade"><span>Pagar os salários em</span><input type="date" value={vencSal} onChange={(e) => setVencSal(e.target.value)} /></label>
              <label className="campo metade"><span>Vencimento das guias</span><input type="date" value={vencGuias} onChange={(e) => setVencGuias(e.target.value)} /></label>
            </div>
          </section>

          <div className="barra-final">
            <div><small className="suave">Vai para o contas a pagar</small><strong>{dinheiro(totalLiquido + fgtsTotal + (num(inss) || 0))}</strong><small className="suave">salários {dinheiro(totalLiquido)} · FGTS {dinheiro(fgtsTotal)} · INSS {dinheiro(num(inss) || 0)}</small></div>
            <span className="espaco" />
            <button className="secundario" onClick={() => { setLeitura(null); setBase(null); }}>Escolher outro PDF</button>
            <button onClick={lancar} disabled={enviando}><Check size={15} /> {enviando ? 'Lançando…' : 'Lançar no contas a pagar'}</button>
          </div>
        </>
      )}
      {!feito && <p className="suave pequeno" style={{ marginTop: '1rem' }}>Os vales que você já lançou continuam como estão: o líquido do recibo já vem com eles descontados. <button className="link-acao" onClick={() => navegar('/funcionarios')}>Cancelar</button></p>}
    </>
  );
}

/** "JOSE DA SILVA" → "Jose da Silva" */
function nomeProprio(s: string) {
  return s
    .toLowerCase()
    .split(/\s+/)
    .map((p, i) => (i > 0 && ['da', 'de', 'do', 'das', 'dos', 'e', 'em'].includes(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(' ');
}
