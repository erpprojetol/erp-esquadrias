import { useEffect, useState, type FormEvent } from 'react';
import { api, ErroApi } from '../../api';
import { useEu } from '../../App';
import { Cadastro } from '../../componentes/Cadastro';
import { dataBR, Modal } from '../../componentes/Modal';
import { dinheiro, lerDinheiro, numero, opcoes } from '../../formato';
import { FORMAS } from './Lancamentos';
import { Conciliacao } from './Conciliacao';
import { ArrowLeftRight, FileUp, Landmark, Plus } from 'lucide-react';
import { avisar } from '../../componentes/Toast';

const TIPOS_CONTA = { corrente: 'Conta corrente', poupanca: 'Poupança', caixa: 'Caixa (dinheiro)', cartao: 'Cartão de crédito', aplicacao: 'Aplicação' };

export function ContasBancarias() {
  const [extrato, setExtrato] = useState<{ id: number; nome: string } | null>(null);
  if (extrato) return <Extrato conta={extrato} aoVoltar={() => setExtrato(null)} />;
  return (
    <Cadastro
      titulo="Contas bancárias"
      subtitulo="Contas e caixas onde o dinheiro entra e sai. Clique em Extrato para conferir e conciliar."
      singular="conta"
      endpoint="/financeiro/contas"
      padrao={{ tipo: 'corrente', saldo_inicial_centavos: 0 }}
      campos={[
        { nome: 'nome', rotulo: 'Nome', obrigatorio: true, placeholder: 'Ex.: Sicoob, Itaú, Caixa da loja' },
        { nome: 'tipo', rotulo: 'Tipo', tipo: 'selecao', obrigatorio: true, opcoes: opcoes(TIPOS_CONTA) },
        { nome: 'banco', rotulo: 'Banco', largura: 'terco' },
        { nome: 'agencia', rotulo: 'Agência', largura: 'terco' },
        { nome: 'numero', rotulo: 'Número da conta', largura: 'terco' },
        { nome: 'saldo_inicial_centavos', rotulo: 'Saldo inicial (R$)', tipo: 'dinheiro', obrigatorio: true, ajuda: 'Saldo no dia em que começou a usar o sistema' },
        { nome: 'data_saldo_inicial', rotulo: 'Data do saldo inicial', placeholder: 'AAAA-MM-DD' },
        { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largura: 'inteira' },
      ]}
      colunas={[
        { rotulo: 'Conta', valor: (r) => <><strong>{r.nome}</strong><small className="linha2">{[r.banco, r.agencia && `ag. ${r.agencia}`, r.numero].filter(Boolean).join(' · ')}</small></> },
        { rotulo: 'Tipo', valor: (r) => TIPOS_CONTA[r.tipo as keyof typeof TIPOS_CONTA] },
        {
          rotulo: '',
          alinhar: 'direita',
          valor: (r) => (
            <button type="button" className="secundario pequeno-botao" onClick={(e) => { e.stopPropagation(); setExtrato({ id: r.id, nome: r.nome }); }}>
              Extrato →
            </button>
          ),
        },
      ]}
    />
  );
}

interface Mov { origem: 'baixa' | 'transf_origem' | 'transf_destino'; id: number; data: string; conciliado: number; forma: string; valor: number; descricao: string; saldo: number }

function Extrato({ conta, aoVoltar }: { conta: { id: number; nome: string }; aoVoltar: () => void }) {
  const eu = useEu();
  const podeEscrever = eu.permissoes.financeiro === 'escrita';
  const hoje = new Date().toLocaleDateString('en-CA');
  const [de, setDe] = useState(new Date(Date.now() - 30 * 86_400_000).toLocaleDateString('en-CA'));
  const [ate, setAte] = useState(hoje);
  const [d, setD] = useState<{ saldo_anterior: number; saldo_final: number; movimentos: Mov[] } | null>(null);
  const [transferir, setTransferir] = useState(false);
  const [aba, setAba] = useState<'movimentos' | 'conciliar'>('movimentos');
  const [pedirOfx, setPedirOfx] = useState(0);
  const [pendentesOfx, setPendentesOfx] = useState(0);
  const [lancar, setLancar] = useState(false);
  const [saldoInicial, setSaldoInicial] = useState(false);
  useEffect(() => {
    api.get<{ totais: Record<string, number> }>(`/extrato?conta_bancaria_id=${conta.id}&situacao=conciliado`).then((r) => setPendentesOfx(r.totais.pendente ?? 0)).catch(() => {});
  }, [conta.id, aba]);

  const carregar = () => api.get<typeof d>(`/financeiro/extrato?conta_id=${conta.id}&de=${de}&ate=${ate}`).then(setD);
  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [de, ate, conta.id]);

  async function conciliar(m: Mov) {
    await api.patch('/financeiro/movimentos/conciliar', { origem: m.origem, id: m.id, conciliado: !m.conciliado });
    carregar();
  }

  const pendentes = d?.movimentos.filter((m) => !m.conciliado).length ?? 0;

  return (
    <>
      <p className="trilha"><a href="#" onClick={(e) => { e.preventDefault(); aoVoltar(); }}>Contas bancárias</a> / {conta.nome}</p>
      <div className="cabecalho-pagina">
        <div>
          <h1>Extrato · {conta.nome}</h1>
          <p className="sub">Movimentos da conta. Importe o extrato do banco (OFX) para conferir tudo automaticamente.</p>
        </div>
        {podeEscrever && (
          <div className="acoes">
            <button className="secundario" onClick={() => setSaldoInicial(true)}><Landmark size={15} /> Saldo inicial</button>
            <button className="secundario" onClick={() => setTransferir(true)}><ArrowLeftRight size={15} /> Transferência</button>
            <button className="secundario" onClick={() => { setAba('conciliar'); setPedirOfx((n) => n + 1); }}><FileUp size={15} /> Importar OFX</button>
            <button onClick={() => setLancar(true)}><Plus size={15} /> Novo lançamento</button>
          </div>
        )}
      </div>
      <div className="abas abas-extrato">
        <button className={aba === 'movimentos' ? 'ativa' : ''} onClick={() => setAba('movimentos')}>Movimentos</button>
        <button className={aba === 'conciliar' ? 'ativa' : ''} onClick={() => setAba('conciliar')}>Conciliar com o banco{pendentesOfx ? ` (${pendentesOfx})` : ''}</button>
      </div>
      {aba === 'conciliar' ? (
        <Conciliacao contaFixa={conta.id} pedirImportacao={pedirOfx} />
      ) : (<>
      <div className="barra-ferramentas">
        <label className="filtro-data">De<input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label className="filtro-data">até<input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
        {d && <span className="suave">{pendentes ? `${pendentes} movimento(s) a conferir` : 'Tudo conferido ✓'}</span>}
      </div>
      {d && (
        <table className="tabela extrato">
          <thead><tr><th style={{ width: 44 }}>OK</th><th>Data</th><th>Descrição</th><th className="direita">Valor</th><th className="direita">Saldo</th></tr></thead>
          <tbody>
            <tr className="saldo-linha"><td /><td>{dataBR(de)}</td><td>Saldo anterior</td><td /><td className="direita"><strong>{dinheiro(d.saldo_anterior)}</strong></td></tr>
            {d.movimentos.map((m) => (
              <tr key={`${m.origem}${m.id}`} className={m.conciliado ? 'conciliado' : ''}>
                <td><input type="checkbox" checked={!!m.conciliado} disabled={!podeEscrever} onChange={() => conciliar(m)} aria-label="Conciliado" /></td>
                <td>{dataBR(m.data)}</td>
                <td>{m.descricao}<small className="linha2">{FORMAS[m.forma] ?? m.forma}</small></td>
                <td className={`direita ${m.valor < 0 ? 'texto-erro' : 'texto-ok-suave'}`}>{dinheiro(m.valor)}</td>
                <td className="direita">{dinheiro(m.saldo)}</td>
              </tr>
            ))}
            <tr className="saldo-linha"><td /><td>{dataBR(ate)}</td><td>Saldo final</td><td /><td className="direita"><strong>{dinheiro(d.saldo_final)}</strong></td></tr>
          </tbody>
        </table>
      )}
      </>)}
      {transferir && <Transferencia origemId={conta.id} aoFechar={() => setTransferir(false)} aoSalvar={() => { setTransferir(false); carregar(); }} />}
      {lancar && <LancamentoNaConta contaId={conta.id} aoFechar={() => setLancar(false)} aoSalvar={() => { setLancar(false); setAba('movimentos'); carregar(); }} />}
      {saldoInicial && <SaldoInicial contaId={conta.id} aoFechar={() => setSaldoInicial(false)} aoSalvar={() => { setSaldoInicial(false); carregar(); }} />}
    </>
  );
}

function Transferencia({ origemId, aoFechar, aoSalvar }: { origemId: number; aoFechar: () => void; aoSalvar: () => void }) {
  const [contas, setContas] = useState<{ id: number; nome: string }[]>([]);
  const [f, setF] = useState({ data: new Date().toLocaleDateString('en-CA'), origem: String(origemId), destino: '', valor: '', descricao: '' });
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    api.get<any[]>('/financeiro/contas?situacao=ativos').then(setContas);
  }, []);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  async function salvar(e: FormEvent) {
    e.preventDefault();
    try {
      await api.post('/financeiro/transferencias', { data: f.data, origem_id: Number(f.origem), destino_id: Number(f.destino), valor_centavos: lerDinheiro(f.valor), descricao: f.descricao });
      aoSalvar();
    } catch (err) {
      setErro(err instanceof ErroApi ? [err.message, ...(err.detalhes?.map((x) => x.mensagem) ?? [])].join(' ') : 'Erro.');
    }
  }
  return (
    <Modal
      titulo="Transferência entre contas"
      aoFechar={aoFechar}
      rodape={<><span className="espaco" /><button className="secundario" type="button" onClick={aoFechar}>Cancelar</button><button type="submit" form="form-transf">Transferir</button></>}
    >
      {erro && <div className="aviso erro">{erro}</div>}
      <form id="form-transf" className="grade-campos" onSubmit={salvar}>
        <label className="campo metade"><span>De</span><select value={f.origem} onChange={set('origem')}>{contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        <label className="campo metade"><span>Para</span><select required value={f.destino} onChange={set('destino')}><option value="">Escolha…</option>{contas.filter((c) => String(c.id) !== f.origem).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        <label className="campo metade"><span>Data</span><input type="date" required value={f.data} onChange={set('data')} /></label>
        <label className="campo metade"><span>Valor (R$)</span><input required value={f.valor} onChange={set('valor')} inputMode="decimal" /></label>
        <label className="campo inteira"><span>Descrição</span><input value={f.descricao} onChange={set('descricao')} maxLength={200} placeholder="Ex.: Depósito do caixa" /></label>
      </form>
    </Modal>
  );
}

const GRUPOS: Record<string, string> = {
  receita_bruta: 'Receita bruta',
  deducoes: 'Deduções (impostos sobre vendas)',
  custo_material: 'Custo de materiais',
  custo_servico: 'Custo de mão de obra e obra',
  despesa_pessoal: 'Despesas com pessoal',
  despesa_administrativa: 'Despesas administrativas',
  despesa_comercial: 'Despesas comerciais',
  despesa_financeira: 'Despesas financeiras',
  receita_financeira: 'Receitas financeiras',
  impostos_lucro: 'IR e CSLL',
  investimento: 'Investimentos (não entra na DRE)',
  outras: 'Outras',
};

export function PlanoContas() {
  return (
    <Cadastro
      titulo="Plano de contas"
      subtitulo="Categorias de receitas e despesas. O grupo define em que linha da DRE cada uma aparece."
      singular="categoria"
      endpoint="/financeiro/categorias"
      padrao={{ tipo: 'despesa', grupo: 'despesa_administrativa' }}
      filtros={[{ nome: 'tipo', rotulo: 'Tipo', opcoes: [{ valor: 'receita', rotulo: 'Receitas' }, { valor: 'despesa', rotulo: 'Despesas' }] }]}
      campos={[
        { nome: 'codigo', rotulo: 'Código', obrigatorio: true, largura: 'terco' },
        { nome: 'nome', rotulo: 'Nome', obrigatorio: true, largura: 'inteira' },
        { nome: 'tipo', rotulo: 'Tipo', tipo: 'selecao', obrigatorio: true, opcoes: [{ valor: 'receita', rotulo: 'Receita' }, { valor: 'despesa', rotulo: 'Despesa' }] },
        { nome: 'grupo', rotulo: 'Grupo na DRE', tipo: 'selecao', obrigatorio: true, opcoes: opcoes(GRUPOS) },
        {
          nome: 'linha_custo',
          rotulo: 'Linha no custo por pedido',
          tipo: 'selecao',
          largura: 'inteira',
          ajuda: 'Para despesas ligadas a um pedido: com qual parte do custo orçado ela é comparada',
          mostrarSe: (v) => v.tipo === 'despesa',
          opcoes: opcoes({ perfis: 'Perfis', vidros: 'Vidros', ferragens: 'Ferragens e acessórios', insumos: 'Insumos e frete', mao_obra: 'Mão de obra e instalação', obra: 'Despesas de obra', comissoes: 'Comissões', outros: 'Outros' }),
        },
        { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largura: 'inteira' },
      ]}
      colunas={[
        { rotulo: 'Código', valor: (r) => <code>{r.codigo}</code> },
        { rotulo: 'Categoria', valor: (r) => <strong>{r.nome}</strong> },
        { rotulo: 'Tipo', valor: (r) => <span className={`situacao ${r.tipo === 'receita' ? 'aprovado' : 'rascunho'}`}>{r.tipo === 'receita' ? 'Receita' : 'Despesa'}</span> },
        { rotulo: 'Grupo na DRE', valor: (r) => GRUPOS[r.grupo] },
      ]}
    />
  );
}

export function CentrosCusto() {
  return (
    <Cadastro
      titulo="Centros de custo"
      subtitulo="Áreas da empresa para separar despesas (fábrica, obras, comercial…)."
      singular="centro de custo"
      endpoint="/financeiro/centros"
      padrao={{}}
      campos={[
        { nome: 'nome', rotulo: 'Nome', obrigatorio: true, largura: 'inteira' },
        { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largura: 'inteira' },
      ]}
      colunas={[{ rotulo: 'Centro de custo', valor: (r) => <strong>{r.nome}</strong> }]}
    />
  );
}

export function CondicoesPagamento() {
  return (
    <Cadastro
      titulo="Condições de pagamento"
      subtitulo="Escolhidas no orçamento. Na aprovação, as parcelas são geradas e lançadas no contas a receber."
      singular="condição"
      endpoint="/cadastros/condicoes"
      padrao={{ modo: 'parcelado', entrada: '0', parcelas: 3, intervalo_dias: 30, primeira_dias: 30, ordem: 50 }}
      campos={[
        { nome: 'nome', rotulo: 'Nome', obrigatorio: true, largura: 'inteira', placeholder: 'Ex.: Entrada + 3x' },
        { nome: 'modo', rotulo: 'Tipo', tipo: 'selecao', obrigatorio: true, opcoes: [{ valor: 'parcelado', rotulo: 'Parcelado (entrada + parcelas)' }, { valor: 'etapas', rotulo: 'Por etapa da obra' }] },
        { nome: 'ordem', rotulo: 'Ordem na lista', tipo: 'inteiro' },
        { nome: 'entrada', rotulo: 'Tem entrada?', tipo: 'selecao', obrigatorio: true, opcoes: [{ valor: '0', rotulo: 'Não' }, { valor: '1', rotulo: 'Sim, na aprovação' }], largura: 'terco', mostrarSe: (v) => v.modo === 'parcelado' },
        { nome: 'entrada_percentual', rotulo: '% da entrada', tipo: 'numero', largura: 'terco', ajuda: 'Vazio = parte igual às parcelas', mostrarSe: (v) => v.modo === 'parcelado' && v.entrada === '1' },
        { nome: 'parcelas', rotulo: 'Nº de parcelas (sem a entrada)', tipo: 'inteiro', largura: 'terco', mostrarSe: (v) => v.modo === 'parcelado' },
        { nome: 'primeira_dias', rotulo: '1ª parcela em (dias)', tipo: 'inteiro', largura: 'terco', mostrarSe: (v) => v.modo === 'parcelado' },
        { nome: 'intervalo_dias', rotulo: 'Intervalo entre parcelas (dias)', tipo: 'inteiro', largura: 'terco', mostrarSe: (v) => v.modo === 'parcelado' },
        { nome: 'pct_aprovacao', rotulo: '% na aprovação', tipo: 'numero', largura: 'terco', mostrarSe: (v) => v.modo === 'etapas' },
        { nome: 'pct_entrega', rotulo: '% na entrega', tipo: 'numero', largura: 'terco', mostrarSe: (v) => v.modo === 'etapas' },
        { nome: 'pct_instalacao', rotulo: '% após a instalação', tipo: 'numero', largura: 'terco', mostrarSe: (v) => v.modo === 'etapas' },
        { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largura: 'inteira' },
      ]}
      colunas={[
        { rotulo: 'Condição', valor: (r) => <strong>{r.nome}</strong> },
        {
          rotulo: 'Como é gerada',
          valor: (r) =>
            r.modo === 'etapas'
              ? [r.pct_aprovacao && `${numero(r.pct_aprovacao)}% aprovação`, r.pct_entrega && `${numero(r.pct_entrega)}% entrega`, r.pct_instalacao && `${numero(r.pct_instalacao)}% instalação`].filter(Boolean).join(' · ')
              : `${r.entrada ? `Entrada${r.entrada_percentual ? ` ${numero(r.entrada_percentual)}%` : ''} + ` : ''}${r.parcelas}x · 1ª em ${r.primeira_dias} dias, a cada ${r.intervalo_dias}`,
        },
      ]}
    />
  );
}

export function PrazosEntrega() {
  return (
    <Cadastro
      titulo="Prazos de entrega"
      subtitulo="Escolhidos no orçamento. A previsão de entrega do pedido é calculada a partir deles."
      singular="prazo"
      endpoint="/cadastros/prazos"
      padrao={{ tipo_dias: 'uteis', a_partir: 'medicao', ordem: 50 }}
      campos={[
        { nome: 'nome', rotulo: 'Nome', obrigatorio: true, largura: 'inteira', placeholder: 'Ex.: 25 dias úteis após a medição' },
        { nome: 'dias', rotulo: 'Dias', tipo: 'inteiro', obrigatorio: true, largura: 'terco' },
        { nome: 'tipo_dias', rotulo: 'Tipo', tipo: 'selecao', obrigatorio: true, opcoes: [{ valor: 'uteis', rotulo: 'Dias úteis' }, { valor: 'corridos', rotulo: 'Dias corridos' }], largura: 'terco' },
        { nome: 'a_partir', rotulo: 'Contados a partir', tipo: 'selecao', obrigatorio: true, opcoes: [{ valor: 'medicao', rotulo: 'Da medição' }, { valor: 'aprovacao', rotulo: 'Da aprovação' }], largura: 'terco' },
        { nome: 'ordem', rotulo: 'Ordem na lista', tipo: 'inteiro', largura: 'terco' },
        { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largura: 'inteira' },
      ]}
      colunas={[
        { rotulo: 'Prazo', valor: (r) => <strong>{r.nome}</strong> },
        { rotulo: 'Regra', valor: (r) => `${r.dias} dias ${r.tipo_dias === 'uteis' ? 'úteis' : 'corridos'} a partir da ${r.a_partir === 'medicao' ? 'medição' : 'aprovação'}` },
      ]}
    />
  );
}

/** Entrada ou saída já realizada nesta conta (ex.: tarifa, venda no balcão, compra paga no PIX). */
function LancamentoNaConta({ contaId, aoFechar, aoSalvar }: { contaId: number; aoFechar: () => void; aoSalvar: () => void }) {
  const [cats, setCats] = useState<{ id: number; codigo: string; nome: string; tipo: string }[]>([]);
  const [pessoas, setPessoas] = useState<{ cliente: { id: number; nome: string }[]; fornecedor: { id: number; nome: string }[] }>({ cliente: [], fornecedor: [] });
  const [f, setF] = useState({ tipo: 'pagar' as 'pagar' | 'receber', descricao: '', categoria: '', valor: '', data: new Date().toLocaleDateString('en-CA'), forma: 'pix', pessoa: '', documento: '' });
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    api.get<typeof cats>('/financeiro/categorias?situacao=ativos&limite=500').then(setCats);
    api.get<typeof pessoas>('/relatorios/pessoas').then(setPessoas).catch(() => {});
  }, []);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const entrada = f.tipo === 'receber';
  async function salvar(e: FormEvent) {
    e.preventDefault();
    const valor = lerDinheiro(f.valor);
    if (!valor || Number.isNaN(valor)) return setErro('Informe o valor.');
    try {
      await api.post('/financeiro/lancamentos', {
        tipo: f.tipo, descricao: f.descricao, categoria_id: Number(f.categoria) || 0, valor_centavos: valor, vencimento: f.data, competencia: f.data,
        conta_bancaria_id: contaId, documento: f.documento || null,
        cliente_id: entrada && f.pessoa ? Number(f.pessoa) : null, fornecedor_id: !entrada && f.pessoa ? Number(f.pessoa) : null,
        quitar: { data: f.data, conta_bancaria_id: contaId, forma: f.forma },
      });
      avisar(entrada ? 'Entrada lançada.' : 'Saída lançada.');
      aoSalvar();
    } catch (err) {
      setErro(err instanceof ErroApi ? [err.message, ...(err.detalhes?.map((x) => x.mensagem) ?? [])].join(' ') : 'Erro.');
    }
  }
  return (
    <Modal titulo="Novo lançamento nesta conta" aoFechar={aoFechar} rodape={<><span className="espaco" /><button className="secundario" type="button" onClick={aoFechar}>Cancelar</button><button type="submit" form="form-lanc-conta">Lançar</button></>}>
      {erro && <div className="aviso erro">{erro}</div>}
      <form id="form-lanc-conta" className="grade-campos" onSubmit={salvar}>
        <div className="campo inteira">
          <div className="segmentado">
            <button type="button" className={!entrada ? 'ativa' : ''} onClick={() => setF({ ...f, tipo: 'pagar', categoria: '', pessoa: '' })}>Saída (pagamento)</button>
            <button type="button" className={entrada ? 'ativa' : ''} onClick={() => setF({ ...f, tipo: 'receber', categoria: '', pessoa: '' })}>Entrada (recebimento)</button>
          </div>
        </div>
        <label className="campo inteira"><span>Descrição *</span><input value={f.descricao} onChange={set('descricao')} required minLength={2} maxLength={200} placeholder={entrada ? 'Ex.: Venda no balcão' : 'Ex.: Tarifa bancária, compra de parafusos'} autoFocus /></label>
        <label className="campo metade"><span>Categoria *</span>
          <select value={f.categoria} onChange={set('categoria')} required>
            <option value="">Escolha…</option>
            {cats.filter((c) => c.tipo === (entrada ? 'receita' : 'despesa')).map((c) => <option key={c.id} value={c.id}>{c.codigo} · {c.nome}</option>)}
          </select>
        </label>
        <label className="campo metade"><span>{entrada ? 'Cliente' : 'Fornecedor'} (opcional)</span>
          <select value={f.pessoa} onChange={set('pessoa')}>
            <option value="">—</option>
            {(entrada ? pessoas.cliente : pessoas.fornecedor).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </label>
        <label className="campo metade"><span>Valor (R$) *</span><input value={f.valor} onChange={set('valor')} inputMode="decimal" placeholder="0,00" required /></label>
        <label className="campo metade"><span>Data</span><input type="date" value={f.data} onChange={set('data')} required /></label>
        <label className="campo metade"><span>Forma</span><select value={f.forma} onChange={set('forma')}>{Object.entries(FORMAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="campo metade"><span>Documento (opcional)</span><input value={f.documento} onChange={set('documento')} maxLength={60} placeholder="NF, recibo…" /></label>
      </form>
      <p className="suave pequeno">Fica registrado como já {entrada ? 'recebido' : 'pago'} nesta conta e entra na DRE pela categoria.</p>
    </Modal>
  );
}

/** Saldo da conta no dia em que começou a usar o sistema. */
function SaldoInicial({ contaId, aoFechar, aoSalvar }: { contaId: number; aoFechar: () => void; aoSalvar: () => void }) {
  const [conta, setConta] = useState<Record<string, any> | null>(null);
  const [f, setF] = useState({ valor: '', data: '' });
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    api.get<Record<string, any>>(`/financeiro/contas/${contaId}`).then((c) => {
      setConta(c);
      setF({ valor: (c.saldo_inicial_centavos / 100).toFixed(2).replace('.', ','), data: c.data_saldo_inicial ?? '' });
    });
  }, [contaId]);
  async function salvar(e: FormEvent) {
    e.preventDefault();
    const negativo = f.valor.trim().startsWith('-');
    const absoluto = lerDinheiro(f.valor.replace('-', '') || '0');
    if (absoluto == null || Number.isNaN(absoluto)) return setErro('Confira o valor.');
    const valor = negativo ? -absoluto : absoluto;
    try {
      const { nome, tipo, banco, agencia, numero: num, observacoes } = conta!;
      await api.put(`/financeiro/contas/${contaId}`, { nome, tipo, banco, agencia, numero: num, observacoes, saldo_inicial_centavos: valor, data_saldo_inicial: f.data || null });
      avisar('Saldo inicial atualizado.');
      aoSalvar();
    } catch (err) {
      setErro(err instanceof ErroApi ? [err.message, ...(err.detalhes?.map((x) => x.mensagem) ?? [])].join(' ') : 'Erro.');
    }
  }
  return (
    <Modal titulo="Saldo inicial da conta" aoFechar={aoFechar} rodape={<><span className="espaco" /><button className="secundario" type="button" onClick={aoFechar}>Cancelar</button><button type="submit" form="form-saldo" disabled={!conta}>Salvar</button></>}>
      {erro && <div className="aviso erro">{erro}</div>}
      <form id="form-saldo" className="grade-campos" onSubmit={salvar}>
        <label className="campo metade"><span>Saldo (R$)</span><input value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} inputMode="decimal" placeholder="0,00" autoFocus /><small>Pode ser negativo (ex.: -1.500,00).</small></label>
        <label className="campo metade"><span>Na data de</span><input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></label>
      </form>
      <p className="suave pequeno">Use o saldo que o banco mostrava no dia em que você começou a lançar no sistema. Os movimentos a partir dessa data somam e diminuem desse valor.</p>
    </Modal>
  );
}
