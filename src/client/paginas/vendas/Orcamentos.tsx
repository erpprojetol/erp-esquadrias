import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { FileText, Plus, Search } from 'lucide-react';
import { api, ErroApi } from '../../api';
import { useEu } from '../../App';
import { dinheiro } from '../../formato';
import { dataBR, Modal, STATUS_ORCAMENTO } from '../../componentes/Modal';

interface Linha {
  id: number;
  numero: string;
  status: string;
  cliente_nome: string;
  obra_nome: string | null;
  validade: string | null;
  criado_em: string;
  total_centavos: number;
  custo_centavos: number;
  total_itens: number;
  pedido_id: number | null;
}

const FILTROS = [
  { valor: '', rotulo: 'Todos' },
  { valor: 'rascunho', rotulo: 'Rascunhos' },
  { valor: 'enviado', rotulo: 'Enviados' },
  { valor: 'aprovado', rotulo: 'Aprovados' },
  { valor: 'recusado', rotulo: 'Recusados' },
];

export function Orcamentos() {
  const eu = useEu();
  const navegar = useNavigate();
  const [lista, setLista] = useState<Linha[] | null>(null);
  const [status, setStatus] = useState('');
  const [busca, setBusca] = useState('');
  const [novo, setNovo] = useState(false);
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get('novo') && eu.permissoes.pedidos === 'escrita') {
      setNovo(true);
      setParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  useEffect(() => {
    const t = setTimeout(() => {
      const q = new URLSearchParams({ ...(status ? { status } : {}), ...(busca ? { busca } : {}) });
      api.get<Linha[]>(`/orcamentos?${q}`).then(setLista);
    }, 250);
    return () => clearTimeout(t);
  }, [status, busca]);

  const hoje = new Date().toISOString().slice(0, 10);
  const enviados = lista?.filter((o) => o.status === 'enviado') ?? [];

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>Orçamentos</h1>
          <p className="sub">Monte o orçamento com as tipologias e gere o pedido na aprovação.</p>
        </div>
        <div className="acoes">
          <Link className="botao secundario" to="/pedidos/excluidos">Excluídos</Link>
          {eu.permissoes.pedidos === 'escrita' && <button onClick={() => setNovo(true)}><Plus size={16} /> Novo orçamento</button>}
        </div>
      </div>

      {!status && enviados.length > 0 && (
        <div className="resumo-cartoes">
          <div className="cartao mini">
            <span>Aguardando resposta</span>
            <strong>{enviados.length}</strong>
            <small>{dinheiro(enviados.reduce((s, o) => s + o.total_centavos, 0))}</small>
          </div>
          <div className="cartao mini">
            <span>Vencendo / vencidos</span>
            <strong>{enviados.filter((o) => o.validade && o.validade <= hoje).length}</strong>
            <small>validade até hoje</small>
          </div>
        </div>
      )}

      <div className="barra-ferramentas">
        <div className="abas" role="tablist">
          {FILTROS.map((f) => (
            <button key={f.valor} role="tab" aria-selected={status === f.valor} className={status === f.valor ? 'ativa' : ''} onClick={() => setStatus(f.valor)}>
              {f.rotulo}
            </button>
          ))}
        </div>
        <div className="campo-icone">
          <Search size={16} />
          <input type="search" placeholder="Buscar por número, cliente ou obra…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
      </div>

      {!lista ? (
        <div className="cartao vazio">Carregando…</div>
      ) : lista.length === 0 ? (
        <div className="cartao estado-vazio">
          <FileText size={32} />
          <strong>Nenhum orçamento {status ? 'nesta situação' : 'ainda'}</strong>
          {!status && eu.permissoes.pedidos === 'escrita' && <div><button className="secundario" onClick={() => setNovo(true)}><Plus size={15} /> Criar o primeiro orçamento</button></div>}
        </div>
      ) : (
        <table className="tabela clicavel">
          <thead>
            <tr><th>Número</th><th>Cliente / obra</th><th>Situação</th><th>Validade</th><th className="direita">Margem</th><th className="direita">Total</th></tr>
          </thead>
          <tbody>
            {lista.map((o) => {
              const margem = o.total_centavos > 0 ? ((o.total_centavos - o.custo_centavos) / o.total_centavos) * 100 : 0;
              const vencido = o.status === 'enviado' && o.validade && o.validade < hoje;
              return (
                <tr key={o.id} onClick={() => navegar(`/orcamentos/${o.id}`)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && navegar(`/orcamentos/${o.id}`)}>
                  <td><code>{o.numero}</code></td>
                  <td><strong>{o.cliente_nome}</strong>{o.obra_nome && <small className="linha2">{o.obra_nome}</small>}</td>
                  <td>
                    <span className={`situacao ${o.status}`}>{STATUS_ORCAMENTO[o.status]}</span>
                    {o.pedido_id && <small className="linha2">Pedido gerado</small>}
                  </td>
                  <td className={vencido ? 'texto-erro' : ''}>{dataBR(o.validade)}{vencido && <small className="linha2">vencido</small>}</td>
                  <td className="direita">{o.total_itens ? `${margem.toFixed(1)}%` : '—'}</td>
                  <td className="direita"><strong>{dinheiro(o.total_centavos)}</strong></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {novo && <NovoOrcamento aoFechar={() => setNovo(false)} />}
    </>
  );
}

function NovoOrcamento({ aoFechar }: { aoFechar: () => void }) {
  const navegar = useNavigate();
  const [clientes, setClientes] = useState<{ id: number; nome: string; cidade: string | null }[]>([]);
  const [form, setForm] = useState({ cliente_id: '', obra_nome: '', obra_endereco: '' });
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    api.get<any[]>('/cadastros/clientes?situacao=ativos&limite=1000').then(setClientes);
  }, []);

  async function criar(e: FormEvent) {
    e.preventDefault();
    try {
      const o = await api.post<{ id: number }>('/orcamentos', { ...form, cliente_id: Number(form.cliente_id) });
      navegar(`/orcamentos/${o.id}`);
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Erro ao criar.');
    }
  }

  return (
    <Modal
      titulo="Novo orçamento"
      aoFechar={aoFechar}
      rodape={
        <>
          <span className="espaco" />
          <button type="button" className="secundario" onClick={aoFechar}>Cancelar</button>
          <button type="submit" form="form-novo-orc" disabled={!form.cliente_id}>Criar orçamento</button>
        </>
      }
    >
      <form id="form-novo-orc" onSubmit={criar} className="grade-campos">
        {erro && <div className="aviso erro campo inteira">{erro}</div>}
        <label className="campo inteira">
          <span>Cliente <span className="obrig">*</span></span>
          <select required value={form.cliente_id} onChange={(e) => setForm({ ...form, cliente_id: e.target.value })}>
            <option value="">Escolha…</option>
            {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.cidade ? ` · ${c.cidade}` : ''}</option>)}
          </select>
          {clientes.length === 0 && <small>Nenhum cliente ativo. <Link to="/cadastros/clientes">Cadastre um cliente</Link> primeiro.</small>}
        </label>
        <label className="campo inteira">
          <span>Nome da obra</span>
          <input value={form.obra_nome} maxLength={200} onChange={(e) => setForm({ ...form, obra_nome: e.target.value })} placeholder="Ex.: Residência Silva, Edifício Aurora" />
        </label>
        <label className="campo inteira">
          <span>Endereço da obra</span>
          <input value={form.obra_endereco} maxLength={300} onChange={(e) => setForm({ ...form, obra_endereco: e.target.value })} />
        </label>
      </form>
    </Modal>
  );
}
