import { useEffect, useMemo, useState, type FormEvent } from 'react';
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
  adiantamento: 'Adiantamento', salario: 'Salário', fgts: 'FGTS', inss: 'INSS', decimo_terceiro: '13º salário', ferias: 'Férias',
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
  const [situacao, setSituacao] = useState<'ativos' | 'inativos'>('ativos');
  const [lista, setLista] = useState<Funcionario[] | null>(null);
  const [form, setForm] = useState<Funcionario | 'novo' | null>(null);
  const [vale, setVale] = useState<Funcionario | null>(null);

  const carregar = () => api.get<Funcionario[]>(`/funcionarios?situacao=${situacao}`).then(setLista);
  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [situacao]);

  const folhaMes = lista?.reduce((s, f) => s + f.salario_centavos, 0) ?? 0;
  const vales = lista?.reduce((s, f) => s + (f.adiantamentos_mes_centavos ?? 0), 0) ?? 0;

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>Funcionários</h1>
          <p className="sub">Salários, adiantamentos, FGTS e INSS vão para o contas a pagar e para a DRE (produção em mão de obra; escritório em despesas com pessoal).</p>
        </div>
        <div className="acoes">
          <Link className="botao secundario" to={`/funcionarios/folha?mes=${mesAtual()}`}><ClipboardList size={16} /> Folha do mês</Link>
          {podeEscrever && <button onClick={() => setForm('novo')}><Plus size={16} /> Novo funcionário</button>}
        </div>
      </div>

      {lista && lista.length > 0 && (
        <div className="grade-kpi" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          <div className="cartao kpi"><span>Funcionários ativos</span><strong>{situacao === 'ativos' ? lista.length : '—'}</strong></div>
          <div className="cartao kpi"><span>Salários (base)</span><strong>{dinheiro(folhaMes)}</strong><small>+ FGTS de 8% ≈ {dinheiro(Math.round(folhaMes * 0.08))}</small></div>
          <div className="cartao kpi"><span>Adiantamentos deste mês</span><strong>{dinheiro(vales)}</strong><small>Serão descontados na folha</small></div>
        </div>
      )}

      <div className="barra-ferramentas">
        <div className="abas">
          <button className={situacao === 'ativos' ? 'ativa' : ''} onClick={() => setSituacao('ativos')}>Ativos</button>
          <button className={situacao === 'inativos' ? 'ativa' : ''} onClick={() => setSituacao('inativos')}>Desligados</button>
        </div>
      </div>

      {!lista ? (
        <div className="cartao vazio">Carregando…</div>
      ) : !lista.length ? (
        <div className="cartao estado-vazio">
          <UserRound size={32} />
          <strong>{situacao === 'ativos' ? 'Nenhum funcionário cadastrado' : 'Nenhum funcionário desligado'}</strong>
          {situacao === 'ativos' && 'Cadastre com nome, CPF e salário. Depois lance os adiantamentos e feche a folha de cada mês.'}
          {situacao === 'ativos' && podeEscrever && <div><button className="secundario" onClick={() => setForm('novo')}><Plus size={15} /> Novo funcionário</button></div>}
        </div>
      ) : (
        <table className="tabela clicavel">
          <thead>
            <tr><th>Nome</th><th>Setor</th><th className="direita">Salário</th><th className="direita">Vales do mês</th><th className="direita">Vales a pagar</th><th /></tr>
          </thead>
          <tbody>
            {lista.map((f) => (
              <tr key={f.id} tabIndex={0} onClick={() => navegar(`/funcionarios/${f.id}`)} onKeyDown={(e) => e.key === 'Enter' && navegar(`/funcionarios/${f.id}`)}>
                <td><strong>{f.nome}</strong><small className="linha2">{[f.funcao, cpfFormatado(f.cpf)].filter(Boolean).join(' · ')}</small></td>
                <td>{SETOR[f.setor]}</td>
                <td className="direita">{dinheiro(f.salario_centavos)}</td>
                <td className="direita">{f.adiantamentos_mes_centavos ? dinheiro(f.adiantamentos_mes_centavos) : '—'}</td>
                <td className="direita">{f.adiantamentos_abertos_centavos ? <span className="texto-erro">{dinheiro(f.adiantamentos_abertos_centavos)}</span> : '—'}</td>
                <td className="direita" onClick={(e) => e.stopPropagation()}>
                  {podeEscrever && f.ativo === 1 && <button className="secundario pequeno-botao" onClick={() => setVale(f)}><HandCoins size={14} /> Adiantamento</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {form && <FormFuncionario f={form === 'novo' ? null : form} aoFechar={() => setForm(null)} aoSalvar={(f) => { setForm(null); navegar(`/funcionarios/${f.id}`); }} />}
      {vale && <NovoPagamento f={vale} natureza="adiantamento" aoFechar={() => setVale(null)} aoSalvar={() => { setVale(null); carregar(); }} />}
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
        <label className="campo inteira"><span>Nome completo *</span><input value={v.nome} onChange={set('nome')} required maxLength={120} autoFocus /></label>
        <label className="campo metade"><span>CPF</span><input value={v.cpf} onChange={set('cpf')} inputMode="numeric" placeholder="000.000.000-00" maxLength={14} /></label>
        <label className="campo metade"><span>Função</span><input value={v.funcao} onChange={set('funcao')} placeholder="Serralheiro, instalador…" maxLength={80} /></label>
        <div className="campo inteira">
          <span>Setor (define a linha da DRE)</span>
          <div className="segmentado">
            <button type="button" className={v.setor === 'producao' ? 'ativa' : ''} onClick={() => setV({ ...v, setor: 'producao' })}>Produção / instalação</button>
            <button type="button" className={v.setor === 'administrativo' ? 'ativa' : ''} onClick={() => setV({ ...v, setor: 'administrativo' })}>Escritório</button>
          </div>
        </div>
        <label className="campo metade"><span>Salário bruto (R$)</span><input value={v.salario} onChange={set('salario')} inputMode="decimal" placeholder="0,00" /></label>
        <label className="campo metade"><span>Admissão</span><input type="date" value={v.admissao} onChange={set('admissao')} /></label>
        <label className="campo metade"><span>Chave PIX</span><input value={v.pix} onChange={set('pix')} maxLength={120} /></label>
        <label className="campo metade"><span>Telefone</span><input value={v.telefone} onChange={set('telefone')} inputMode="tel" maxLength={30} /></label>
        <label className="campo inteira"><span>Observações</span><textarea value={v.observacoes} onChange={set('observacoes')} rows={2} maxLength={1000} /></label>
        {f && <label className="check-inline inteira"><input type="checkbox" checked={v.ativo} onChange={(e) => setV({ ...v, ativo: e.target.checked })} /> Funcionário ativo (desmarque quando for desligado)</label>}
      </form>
    </Modal>
  );
}

// ---------------- Adiantamento / outros pagamentos ----------------

function NovoPagamento({ f, natureza: inicial, aoFechar, aoSalvar }: { f: Funcionario; natureza: string; aoFechar: () => void; aoSalvar: () => void }) {
  const [contas, setContas] = useState<Conta[]>([]);
  const [v, setV] = useState({ natureza: inicial, valor: '', vencimento: hoje(), competencia: mesAtual(), descricao: '', pagoAgora: inicial === 'adiantamento', conta: '', forma: 'pix' });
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
        natureza: v.natureza, valor_centavos: valor, vencimento: v.vencimento, competencia: v.competencia, descricao: v.descricao || null,
        quitar: v.pagoAgora && v.conta ? { data: v.vencimento, conta_bancaria_id: Number(v.conta), forma: v.forma } : null,
      });
      avisar(v.pagoAgora ? 'Lançado e quitado.' : 'Lançado no contas a pagar.');
      aoSalvar();
    } catch (err) {
      setErro(erroDe(err));
    }
  }
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  return (
    <Modal titulo={`${v.natureza === 'adiantamento' ? 'Adiantamento' : 'Pagamento'} · ${f.nome}`} aoFechar={aoFechar} rodape={<><span className="espaco" /><button className="secundario" onClick={aoFechar}>Cancelar</button><button form="form-pag"><Check size={15} /> Lançar</button></>}>
      <form id="form-pag" className="grade-campos" onSubmit={salvar}>
        {erro && <div className="aviso erro inteira">{erro}</div>}
        <label className="campo metade">
          <span>Tipo</span>
          <select value={v.natureza} onChange={set('natureza')}>
            {['adiantamento', 'decimo_terceiro', 'ferias', 'rescisao', 'beneficio', 'bonus', 'outro'].map((n) => <option key={n} value={n}>{NATUREZAS[n]}</option>)}
          </select>
        </label>
        <label className="campo metade"><span>Valor (R$)</span><input value={v.valor} onChange={set('valor')} inputMode="decimal" placeholder="0,00" autoFocus /></label>
        <label className="campo metade"><span>Vencimento / data</span><input type="date" value={v.vencimento} onChange={set('vencimento')} /></label>
        <label className="campo metade">
          <span>{v.natureza === 'adiantamento' ? 'Descontar na folha de' : 'Mês (DRE)'}</span>
          <input type="month" value={v.competencia} onChange={set('competencia')} />
        </label>
        {v.natureza !== 'adiantamento' && <label className="campo inteira"><span>Descrição (opcional)</span><input value={v.descricao} onChange={set('descricao')} maxLength={200} placeholder={`${NATUREZAS[v.natureza]} · ${f.nome}`} /></label>}
        <label className="check-inline inteira"><input type="checkbox" checked={v.pagoAgora} onChange={(e) => setV({ ...v, pagoAgora: e.target.checked })} /> Já foi pago (registra a saída do caixa nesta data)</label>
        {v.pagoAgora && (
          <>
            <label className="campo metade"><span>Saiu da conta</span><select value={v.conta} onChange={set('conta')}>{contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
            <label className="campo metade"><span>Forma</span><select value={v.forma} onChange={set('forma')}><option value="pix">PIX</option><option value="transferencia">Transferência</option><option value="dinheiro">Dinheiro</option><option value="outro">Outro</option></select></label>
          </>
        )}
        {f.pix && <small className="suave inteira">PIX do funcionário: <b>{f.pix}</b></small>}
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
            <Link className="botao secundario" to={`/financeiro/relatorio-pessoa?pessoa=funcionario&id=${f.id}`}><ClipboardList size={15} /> Relatório</Link>
            <button className="secundario" onClick={() => setEditar(true)}><Pencil size={15} /> Editar</button>
            <button className="secundario" onClick={() => setNovo('decimo_terceiro')}><Banknote size={15} /> Outro pagamento</button>
            {f.ativo === 1 && <button onClick={() => setNovo('adiantamento')}><HandCoins size={15} /> Novo adiantamento</button>}
          </div>
        )}
      </div>

      <div className="grade-kpi" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <div className="cartao kpi"><span>Salário bruto</span><strong>{dinheiro(f.salario_centavos)}</strong>{f.pix && <small>PIX: {f.pix}</small>}</div>
        <div className="cartao kpi"><span>Adiantamentos a pagar</span><strong className={valesAbertos ? 'texto-erro' : ''}>{dinheiro(valesAbertos)}</strong></div>
        <div className="cartao kpi"><span>Tudo em aberto</span><strong>{dinheiro(abertos.reduce((s, p) => s + p.saldo_centavos, 0))}</strong><small>{abertos.length} {abertos.length === 1 ? 'pagamento' : 'pagamentos'}</small></div>
      </div>

      <section className="cartao">
        <div className="cartao-titulo">
          <h2>Pagamentos</h2>
          <div className="abas">
            <button className={filtro === 'todos' ? 'ativa' : ''} onClick={() => setFiltro('todos')}>Todos</button>
            <button className={filtro === 'abertos' ? 'ativa' : ''} onClick={() => setFiltro('abertos')}>Em aberto</button>
          </div>
        </div>
        {!pagamentos.length ? (
          <div className="estado-vazio" style={{ padding: '1.5rem' }}><Inbox size={28} /><strong>Nenhum pagamento</strong>Lance um adiantamento ou feche a folha do mês.</div>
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
                    <td>{p.descricao}<small className="linha2">{NATUREZAS[p.natureza_pessoal] ?? ''}{p.natureza_pessoal === 'adiantamento' && (p.folha_id ? ' · já descontado na folha' : ` · desconta na folha de ${p.competencia.slice(5, 7)}/${p.competencia.slice(0, 4)}`)}</small></td>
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

// ---------------- Folha do mês ----------------

interface ItemFolha {
  funcionario_id: number;
  nome: string;
  setor: 'producao' | 'administrativo';
  funcao: string | null;
  salario_centavos?: number;
  adiantamentos_centavos: number;
  bruto_centavos?: number;
  inss_centavos?: number;
  outros_descontos_centavos?: number;
  liquido_centavos?: number;
}

export function FolhaMes() {
  const eu = useEu();
  const podeEscrever = eu.permissoes.financeiro === 'escrita';
  const [params, setParams] = useSearchParams();
  const competencia = params.get('mes') ?? mesAtual();
  const [d, setD] = useState<{ fechada: boolean; itens: ItemFolha[]; vencimentos?: { salario: string; fgts: string; inss: string }; contas?: Pagamento[]; algum_pago?: boolean; folha?: { bruto_centavos: number; liquido_centavos: number; fgts_centavos: number; inss_centavos: number } } | null>(null);
  const [linhas, setLinhas] = useState<Record<number, { bruto: string; inss: string; outros: string; incluir: boolean }>>({});
  const [fgts, setFgts] = useState<string | null>(null);
  const [inssGuia, setInssGuia] = useState<string | null>(null);
  const [venc, setVenc] = useState({ salario: '', fgts: '', inss: '' });
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const carregar = () =>
    api.get<NonNullable<typeof d>>(`/funcionarios/folha/${competencia}`).then((r) => {
      setD(r);
      setLinhas(Object.fromEntries(r.itens.map((i) => [i.funcionario_id, { bruto: centavosParaTexto(i.salario_centavos ?? 0), inss: '', outros: '', incluir: true }])));
      setFgts(null);
      setInssGuia(null);
      if (r.vencimentos) setVenc(r.vencimentos);
    });
  useEffect(() => {
    setD(null);
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [competencia]);

  const num = (s: string) => (s.trim() ? lerDinheiro(s) ?? NaN : 0);
  const calc = useMemo(() => {
    if (!d || d.fechada) return null;
    const itens = d.itens.filter((i) => linhas[i.funcionario_id]?.incluir).map((i) => {
      const l = linhas[i.funcionario_id];
      const bruto = num(l.bruto), inss = num(l.inss), outros = num(l.outros);
      return { i, bruto, inss, outros, liquido: bruto - inss - outros - i.adiantamentos_centavos };
    });
    const bruto = itens.reduce((s, x) => s + (x.bruto || 0), 0);
    const inssDesc = itens.reduce((s, x) => s + (x.inss || 0), 0);
    return { itens, bruto, inssDesc, liquido: itens.reduce((s, x) => s + x.liquido, 0), fgtsAuto: Math.round(bruto * 0.08) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, linhas]);

  const fgtsValor = fgts != null ? num(fgts) : calc?.fgtsAuto ?? 0;
  const inssValor = inssGuia != null ? num(inssGuia) : calc?.inssDesc ?? 0;

  async function fechar() {
    if (!calc) return;
    setErro(null);
    if (calc.itens.some((x) => Number.isNaN(x.bruto) || Number.isNaN(x.inss) || Number.isNaN(x.outros)) || Number.isNaN(fgtsValor) || Number.isNaN(inssValor)) return setErro('Confira os valores digitados.');
    const neg = calc.itens.find((x) => x.liquido < 0);
    if (neg) return setErro(`O líquido de ${neg.i.nome} ficou negativo.`);
    if (!confirm(`Fechar a folha de ${rotuloMes(competencia)} e lançar ${dinheiro(calc.liquido + fgtsValor + inssValor)} no contas a pagar?`)) return;
    setEnviando(true);
    try {
      await api.post(`/funcionarios/folha/${competencia}`, {
        itens: calc.itens.map((x) => ({ funcionario_id: x.i.funcionario_id, bruto_centavos: x.bruto, inss_centavos: x.inss, outros_descontos_centavos: x.outros })),
        fgts_centavos: fgtsValor, inss_guia_centavos: inssValor,
        vencimento_salario: venc.salario, vencimento_fgts: venc.fgts, vencimento_inss: venc.inss,
      });
      avisar('Folha fechada e lançada no contas a pagar.');
      carregar();
    } catch (err) {
      setErro(erroDe(err));
    } finally {
      setEnviando(false);
    }
  }
  async function reabrir() {
    if (!confirm('Reabrir a folha? Os salários e guias lançados por ela serão apagados do contas a pagar (os adiantamentos continuam).')) return;
    try {
      await api.delete(`/funcionarios/folha/${competencia}`);
      avisar('Folha reaberta.');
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
  const setL = (id: number, k: 'bruto' | 'inss' | 'outros') => (e: { target: { value: string } }) => setLinhas({ ...linhas, [id]: { ...linhas[id], [k]: e.target.value } });

  return (
    <>
      <p className="trilha"><Link to="/funcionarios">Funcionários</Link> / Folha</p>
      <div className="cabecalho-pagina">
        <div>
          <h1>Folha de {rotuloMes(competencia)}</h1>
          <p className="sub">Confira os valores com a folha do contador. Ao fechar, o líquido de cada um e as guias de FGTS e INSS vão para o contas a pagar, na DRE deste mês.</p>
        </div>
        <div className="acoes">
          <button className="secundario" onClick={() => mudarMes(-1)}>← Mês anterior</button>
          <input type="month" value={competencia} onChange={(e) => e.target.value && setParams({ mes: e.target.value }, { replace: true })} aria-label="Mês" />
          <button className="secundario" onClick={() => mudarMes(1)}>Próximo →</button>
        </div>
      </div>
      {erro && <div className="aviso erro">{erro}</div>}

      {!d ? (
        <div className="cartao vazio">Carregando…</div>
      ) : d.fechada ? (
        <>
          <div className="aviso ok"><Check size={16} /><span>Folha fechada. Salários e guias estão no contas a pagar; quite por aqui ou no financeiro.</span></div>
          <div className="grade-kpi">
            <div className="cartao kpi"><span>Bruto</span><strong>{dinheiro(d.folha!.bruto_centavos)}</strong></div>
            <div className="cartao kpi"><span>Líquido a pagar</span><strong>{dinheiro(d.folha!.liquido_centavos)}</strong></div>
            <div className="cartao kpi"><span>FGTS</span><strong>{dinheiro(d.folha!.fgts_centavos)}</strong></div>
            <div className="cartao kpi"><span>INSS</span><strong>{dinheiro(d.folha!.inss_centavos)}</strong></div>
          </div>
          <section className="cartao">
            <h2>Funcionários</h2>
            <table className="tabela compacta">
              <thead><tr><th>Nome</th><th className="direita">Bruto</th><th className="direita">INSS</th><th className="direita">Outros desc.</th><th className="direita">Adiantamentos</th><th className="direita">Líquido</th></tr></thead>
              <tbody>
                {d.itens.map((i) => (
                  <tr key={i.funcionario_id}>
                    <td><Link to={`/funcionarios/${i.funcionario_id}`}>{i.nome}</Link></td>
                    <td className="direita">{dinheiro(i.bruto_centavos!)}</td>
                    <td className="direita">{dinheiro(i.inss_centavos!)}</td>
                    <td className="direita">{dinheiro(i.outros_descontos_centavos!)}</td>
                    <td className="direita">{dinheiro(i.adiantamentos_centavos)}</td>
                    <td className="direita"><strong>{dinheiro(i.liquido_centavos!)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section className="cartao">
            <h2>Lançado no contas a pagar</h2>
            <table className="tabela compacta">
              <thead><tr><th>Vencimento</th><th>Descrição</th><th className="direita">Valor</th><th>Situação</th></tr></thead>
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
            {podeEscrever && !d.algum_pago && <button className="secundario" onClick={reabrir} style={{ marginTop: '0.8rem' }}><Undo2 size={15} /> Reabrir folha para corrigir</button>}
          </section>
        </>
      ) : !d.itens.length ? (
        <div className="cartao estado-vazio"><UserRound size={32} /><strong>Nenhum funcionário ativo</strong><Link to="/funcionarios">Cadastre os funcionários</Link> para montar a folha.</div>
      ) : (
        <>
          <section className="cartao">
            <h2>Salários do mês</h2>
            <div className="tabela-rolavel">
              <table className="tabela compacta folha-tabela">
                <thead>
                  <tr><th /><th>Funcionário</th><th className="direita">Salário bruto + extras</th><th className="direita">INSS descontado</th><th className="direita">Outros descontos</th><th className="direita">Adiantamentos</th><th className="direita">Líquido</th></tr>
                </thead>
                <tbody>
                  {d.itens.map((i) => {
                    const l = linhas[i.funcionario_id];
                    if (!l) return null;
                    const x = calc?.itens.find((y) => y.i.funcionario_id === i.funcionario_id);
                    return (
                      <tr key={i.funcionario_id} className={l.incluir ? '' : 'inativo'}>
                        <td><input type="checkbox" checked={l.incluir} onChange={(e) => setLinhas({ ...linhas, [i.funcionario_id]: { ...l, incluir: e.target.checked } })} aria-label={`Incluir ${i.nome}`} /></td>
                        <td><strong>{i.nome}</strong><small className="linha2">{[i.funcao, SETOR[i.setor]].filter(Boolean).join(' · ')}</small></td>
                        <td className="direita"><input className="valor" value={l.bruto} onChange={setL(i.funcionario_id, 'bruto')} inputMode="decimal" disabled={!l.incluir} /></td>
                        <td className="direita"><input className="valor" value={l.inss} onChange={setL(i.funcionario_id, 'inss')} inputMode="decimal" placeholder="0,00" disabled={!l.incluir} /></td>
                        <td className="direita"><input className="valor" value={l.outros} onChange={setL(i.funcionario_id, 'outros')} inputMode="decimal" placeholder="0,00" disabled={!l.incluir} /></td>
                        <td className="direita">{i.adiantamentos_centavos ? <span className="texto-erro">− {dinheiro(i.adiantamentos_centavos)}</span> : '—'}</td>
                        <td className="direita"><strong className={x && x.liquido < 0 ? 'texto-erro' : ''}>{x && !Number.isNaN(x.liquido) ? dinheiro(x.liquido) : '—'}</strong></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="suave pequeno">Os adiantamentos com “desconta na folha de {competencia.slice(5)}/{competencia.slice(0, 4)}” já aparecem descontados. Horas extras, comissão ou faltas: ajuste o bruto ou use “outros descontos”.</p>
          </section>

          <div className="duas-colunas-iguais">
            <section className="cartao">
              <h2>Guias (encargos)</h2>
              <div className="grade-campos">
                <label className="campo metade">
                  <span>FGTS (R$)</span>
                  <input value={fgts ?? centavosParaTexto(calc?.fgtsAuto ?? 0)} onChange={(e) => setFgts(e.target.value)} inputMode="decimal" />
                  <small>8% do bruto, calculado. Ajuste se a guia vier diferente.</small>
                </label>
                <label className="campo metade">
                  <span>INSS da guia (R$)</span>
                  <input value={inssGuia ?? centavosParaTexto(calc?.inssDesc ?? 0)} onChange={(e) => setInssGuia(e.target.value)} inputMode="decimal" />
                  <small>Soma do INSS descontado. Some a parte da empresa, se houver.</small>
                </label>
              </div>
            </section>
            <section className="cartao">
              <h2>Vencimentos</h2>
              <div className="grade-campos">
                <label className="campo inteira"><span>Salários (5º dia útil)</span><input type="date" value={venc.salario} onChange={(e) => setVenc({ ...venc, salario: e.target.value })} /></label>
                <label className="campo metade"><span>FGTS</span><input type="date" value={venc.fgts} onChange={(e) => setVenc({ ...venc, fgts: e.target.value })} /></label>
                <label className="campo metade"><span>INSS</span><input type="date" value={venc.inss} onChange={(e) => setVenc({ ...venc, inss: e.target.value })} /></label>
              </div>
            </section>
          </div>

          <section className="cartao resumo-folha">
            <div><span>Líquido dos salários</span><strong>{dinheiro(calc?.liquido ?? 0)}</strong></div>
            <div><span>FGTS</span><strong>{dinheiro(Number.isNaN(fgtsValor) ? 0 : fgtsValor)}</strong></div>
            <div><span>INSS</span><strong>{dinheiro(Number.isNaN(inssValor) ? 0 : inssValor)}</strong></div>
            <div className="total"><span>Custo da folha na DRE</span><strong>{dinheiro((calc?.bruto ?? 0) + (Number.isNaN(fgtsValor) ? 0 : fgtsValor) + Math.max(0, (Number.isNaN(inssValor) ? 0 : inssValor) - (calc?.inssDesc ?? 0)))}</strong></div>
            {podeEscrever && <button onClick={fechar} disabled={enviando || !calc?.itens.length}><Check size={16} /> {enviando ? 'Fechando…' : 'Fechar folha e lançar'}</button>}
          </section>
        </>
      )}
    </>
  );
}
