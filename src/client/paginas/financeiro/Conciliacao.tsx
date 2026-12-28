import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, FileUp, Inbox, Link2, Plus, Undo2, X } from 'lucide-react';
import { api, ErroApi } from '../../api';
import { useEu } from '../../App';
import { dinheiro } from '../../formato';
import { dataBR } from '../../componentes/Modal';
import { avisar } from '../../componentes/Toast';

interface Conta { id: number; nome: string; ativo: number }
interface Categoria { id: number; codigo: string; nome: string; tipo: 'receita' | 'despesa'; ativo: number }
interface SugestaoBaixa { id: number; data: string; descricao: string; pessoa: string | null }
interface SugestaoConta { id: number; descricao: string; vencimento: string | null; pessoa: string | null }
interface Item {
  id: number;
  data: string;
  valor_centavos: number;
  descricao: string | null;
  documento: string | null;
  situacao: string;
  lancamento_id?: number | null;
  lancamento_descricao?: string | null;
  sugestao_baixa?: SugestaoBaixa | null;
  sugestao_contas?: SugestaoConta[];
}

/** Lê o arquivo OFX respeitando a codificação (bancos brasileiros costumam usar Windows-1252). */
async function lerArquivo(f: File) {
  const bytes = new Uint8Array(await f.arrayBuffer());
  const cabecalho = new TextDecoder('ascii').decode(bytes.slice(0, 600));
  const utf8 = /ENCODING:\s*UTF-?8|encoding="utf-?8"|CHARSET:\s*UTF-?8/i.test(cabecalho);
  return new TextDecoder(utf8 ? 'utf-8' : 'windows-1252').decode(bytes);
}

/** Importação do extrato (OFX) e conciliação com o que já está lançado. */
export function Conciliacao({ contaFixa, pedirImportacao = 0 }: { contaFixa?: number; pedirImportacao?: number } = {}) {
  const eu = useEu();
  const podeEscrever = eu.permissoes.financeiro === 'escrita';
  const [params, setParams] = useSearchParams();
  const [contas, setContas] = useState<Conta[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const conta = contaFixa ?? (Number(params.get('conta')) || contas[0]?.id || 0);
  const [aba, setAba] = useState<'pendente' | 'conciliado' | 'ignorado'>('pendente');
  const [dados, setDados] = useState<{ itens: Item[]; totais: Record<string, number> } | null>(null);
  const [importando, setImportando] = useState(false);
  const [resultado, setResultado] = useState<string | null>(null);
  const arquivo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.get<Conta[]>('/financeiro/contas?situacao=ativos').then(setContas);
    api.get<Categoria[]>('/financeiro/categorias?situacao=ativos&limite=500').then(setCategorias).catch(() => {});
  }, []);
  const carregar = () => conta && api.get<typeof dados>(`/extrato?conta_bancaria_id=${conta}&situacao=${aba}`).then(setDados);
  useEffect(() => {
    setDados(null);
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conta, aba]);

  // O botão "Importar OFX" do extrato abre o seletor de arquivo daqui.
  useEffect(() => {
    if (pedirImportacao > 0) arquivo.current?.click();
  }, [pedirImportacao]);

  async function importar(f: File) {
    setImportando(true);
    setResultado(null);
    try {
      const r = await api.post<{ lidas: number; novas: number; ja_importadas: number; de: string; ate: string; conta_no_arquivo: string | null }>('/extrato/importar', {
        conta_bancaria_id: conta,
        conteudo: await lerArquivo(f),
      });
      setResultado(
        `${r.lidas} movimentações de ${dataBR(r.de)} a ${dataBR(r.ate)}: ${r.novas} novas${r.ja_importadas ? `, ${r.ja_importadas} já tinham sido importadas` : ''}.${r.conta_no_arquivo ? ` Arquivo: ${r.conta_no_arquivo}.` : ''}`,
      );
      setAba('pendente');
      carregar();
    } catch (e) {
      avisar(e instanceof ErroApi ? e.message : 'Não foi possível importar.', 'erro');
    } finally {
      setImportando(false);
      if (arquivo.current) arquivo.current.value = '';
    }
  }

  async function conciliar(i: Item, corpo: Record<string, unknown>, aviso = 'Conciliado.') {
    try {
      await api.post(`/extrato/${i.id}/conciliar`, corpo);
      setDados((d) => d && { ...d, itens: d.itens.filter((x) => x.id !== i.id), totais: { ...d.totais, pendente: (d.totais.pendente ?? 1) - 1 } });
      avisar(aviso);
    } catch (e) {
      avisar(e instanceof ErroApi ? e.message : 'Erro ao conciliar.', 'erro');
    }
  }

  async function conciliarSugestoes() {
    const alvo = (dados?.itens ?? []).filter((i) => i.sugestao_baixa || i.sugestao_contas?.length === 1);
    if (!alvo.length) return;
    if (!confirm(`Aplicar a sugestão em ${alvo.length} ${alvo.length === 1 ? 'linha' : 'linhas'}?`)) return;
    for (const i of alvo) {
      await api
        .post(`/extrato/${i.id}/conciliar`, i.sugestao_baixa ? { acao: 'vincular', baixa_id: i.sugestao_baixa.id } : { acao: 'baixar', lancamento_id: i.sugestao_contas![0].id })
        .catch(() => {});
    }
    avisar(`${alvo.length} linhas conciliadas.`);
    carregar();
  }

  async function desfazer(i: Item) {
    await api.post(`/extrato/${i.id}/desfazer`, {});
    avisar('Linha voltou para pendente.');
    carregar();
  }

  const sugeriveis = (dados?.itens ?? []).filter((i) => i.sugestao_baixa || i.sugestao_contas?.length === 1).length;

  return (
    <>
      <input ref={arquivo} type="file" accept=".ofx,.OFX,application/x-ofx" hidden onChange={(e) => e.target.files?.[0] && importar(e.target.files[0])} />
      {!contaFixa && <div className="cabecalho-pagina">
        <div>
          <h1>Conciliação bancária</h1>
          <p className="sub">Importe o extrato do banco (arquivo OFX) e confira cada movimentação com o que está lançado no sistema.</p>
        </div>
        {podeEscrever && (
          <div className="acoes">
            <button onClick={() => arquivo.current?.click()} disabled={!conta || importando}><FileUp size={16} /> {importando ? 'Importando…' : 'Importar extrato OFX'}</button>
          </div>
        )}
      </div>}

      <div className="barra-ferramentas">
        {!contaFixa && (
          <select value={conta || ''} onChange={(e) => setParams({ conta: e.target.value }, { replace: true })} aria-label="Conta bancária">
            {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        )}
        {contaFixa && importando && <span className="suave">Importando…</span>}
        <div className="abas">
          {(['pendente', 'conciliado', 'ignorado'] as const).map((a) => (
            <button key={a} className={aba === a ? 'ativa' : ''} onClick={() => setAba(a)}>
              {a === 'pendente' ? 'A conferir' : a === 'conciliado' ? 'Conciliadas' : 'Ignoradas'}
              {dados?.totais[a] ? ` (${dados.totais[a]})` : ''}
            </button>
          ))}
        </div>
        {aba === 'pendente' && podeEscrever && sugeriveis > 0 && (
          <button className="secundario" onClick={conciliarSugestoes}><Check size={15} /> Aceitar {sugeriveis} {sugeriveis === 1 ? 'sugestão' : 'sugestões'}</button>
        )}
      </div>

      {resultado && <div className="aviso ok"><span>{resultado}</span></div>}
      <p className="suave pequeno nao-imprimir" style={{ marginTop: 0 }}>
        No internet banking, procure por “Exportar extrato” e escolha o formato <strong>OFX</strong> (às vezes chamado de “Money” ou “Quicken”). Importar o mesmo período de novo não duplica nada.
      </p>

      {!dados ? (
        <div className="cartao vazio">{contas.length ? 'Carregando…' : <>Cadastre uma conta bancária em <Link to="/financeiro/contas">Contas bancárias</Link>.</>}</div>
      ) : !dados.itens.length ? (
        <div className="cartao estado-vazio">
          <Inbox size={32} />
          <strong>{aba === 'pendente' ? 'Nada a conferir' : 'Nenhuma linha aqui'}</strong>
          {aba === 'pendente' && 'Importe o extrato OFX desta conta para começar.'}
        </div>
      ) : (
        <div className="lista-extrato">
          {dados.itens.map((i) => (
            <LinhaExtrato key={i.id} i={i} aba={aba} podeEscrever={podeEscrever} categorias={categorias} aoConciliar={conciliar} aoDesfazer={desfazer} />
          ))}
        </div>
      )}
    </>
  );
}

function LinhaExtrato({ i, aba, podeEscrever, categorias, aoConciliar, aoDesfazer }: {
  i: Item; aba: string; podeEscrever: boolean; categorias: Categoria[];
  aoConciliar: (i: Item, corpo: Record<string, unknown>, aviso?: string) => void; aoDesfazer: (i: Item) => void;
}) {
  const entrada = i.valor_centavos > 0;
  const [criando, setCriando] = useState(false);
  const [desc, setDesc] = useState(i.descricao ?? '');
  const [cat, setCat] = useState('');
  const [contaEscolhida, setContaEscolhida] = useState(i.sugestao_contas?.[0]?.id ?? 0);
  const cats = categorias.filter((c) => c.tipo === (entrada ? 'receita' : 'despesa'));

  return (
    <div className={`cartao linha-extrato ${entrada ? 'entrada' : 'saida'}`}>
      <div className="le-topo">
        <div>
          <span className="le-data">{dataBR(i.data)}</span>
          <strong>{i.descricao || 'Movimento'}</strong>
          {i.documento && <small className="suave"> · doc. {i.documento}</small>}
        </div>
        <strong className={`le-valor ${entrada ? 'texto-ok' : 'texto-erro'}`}>{entrada ? '+' : '−'} {dinheiro(Math.abs(i.valor_centavos))}</strong>
      </div>

      {aba !== 'pendente' ? (
        <div className="le-acoes">
          {i.lancamento_id ? <span className="suave">Ligado a <Link to={`/financeiro/lancamento/${i.lancamento_id}`}>{i.lancamento_descricao}</Link></span> : <span className="suave">{aba === 'ignorado' ? 'Ignorada' : ''}</span>}
          {podeEscrever && <button className="secundario pequeno-botao" onClick={() => aoDesfazer(i)}><Undo2 size={13} /> Desfazer</button>}
        </div>
      ) : !podeEscrever ? null : criando ? (
        <div className="le-criar">
          <input value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={200} placeholder="Descrição" aria-label="Descrição" />
          <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoria">
            <option value="">Categoria…</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.codigo} · {c.nome}</option>)}
          </select>
          <button disabled={!cat || desc.trim().length < 2} onClick={() => aoConciliar(i, { acao: 'criar', descricao: desc, categoria_id: Number(cat) }, 'Lançamento criado e conciliado.')}><Check size={15} /> Lançar</button>
          <button className="secundario" onClick={() => setCriando(false)}><X size={15} /></button>
        </div>
      ) : (
        <div className="le-acoes">
          {i.sugestao_baixa ? (
            <>
              <span className="le-sugestao"><Link2 size={14} /> Já lançado: <b>{i.sugestao_baixa.descricao}</b>{i.sugestao_baixa.pessoa && ` · ${i.sugestao_baixa.pessoa}`} · {dataBR(i.sugestao_baixa.data)}</span>
              <button onClick={() => aoConciliar(i, { acao: 'vincular', baixa_id: i.sugestao_baixa!.id })}><Check size={15} /> Conciliar</button>
            </>
          ) : i.sugestao_contas?.length ? (
            <>
              <span className="le-sugestao">
                {entrada ? 'Receber' : 'Pagar'}:{' '}
                <select value={contaEscolhida} onChange={(e) => setContaEscolhida(Number(e.target.value))} aria-label="Conta em aberto">
                  {i.sugestao_contas.map((c) => <option key={c.id} value={c.id}>{c.descricao}{c.pessoa ? ` · ${c.pessoa}` : ''}{c.vencimento ? ` · vence ${dataBR(c.vencimento)}` : ''}</option>)}
                </select>
              </span>
              <button onClick={() => aoConciliar(i, { acao: 'baixar', lancamento_id: contaEscolhida }, entrada ? 'Recebimento registrado.' : 'Pagamento registrado.')}><Check size={15} /> Dar baixa</button>
            </>
          ) : (
            <span className="suave">Nada lançado com este valor.</span>
          )}
          <button className="secundario" onClick={() => setCriando(true)}><Plus size={15} /> Criar lançamento</button>
          <button className="secundario" onClick={() => aoConciliar(i, { acao: 'ignorar' }, 'Linha ignorada.')}>Ignorar</button>
        </div>
      )}
    </div>
  );
}
