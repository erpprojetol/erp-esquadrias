import { useCallback, useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Inbox, Plus, Search, Truck, UserRound } from 'lucide-react';
import { api } from '../../api';
import { useEu } from '../../App';
import { Formulario, type Registro } from '../../componentes/Cadastro';
import { formatarDocumento } from '../../formato';
import { camposCliente, camposFornecedor } from './Cadastros';

type Tipo = 'cliente' | 'fornecedor';
type Filtro = 'todos' | 'clientes' | 'fornecedores';
type Item = Registro & { _tipo: Tipo };

const ENDPOINT: Record<Tipo, string> = { cliente: '/cadastros/clientes', fornecedor: '/cadastros/fornecedores' };
const CAMPOS = { cliente: camposCliente, fornecedor: camposFornecedor };

/** Clientes e fornecedores numa tela só; no cadastro basta escolher o que a pessoa é. */
export function Contatos() {
  const eu = useEu();
  const podeEditar = eu.permissoes.cadastros === 'escrita';
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  const tipoDaRota: Tipo = pathname.includes('fornecedores') ? 'fornecedor' : 'cliente';

  const [filtro, setFiltro] = useState<Filtro>(() => (params.get('ver') as Filtro) || (tipoDaRota === 'fornecedor' ? 'fornecedores' : 'todos'));
  const [busca, setBusca] = useState('');
  const [situacao, setSituacao] = useState<'ativos' | 'inativos' | 'todos'>('ativos');
  const [lista, setLista] = useState<Item[] | null>(null);
  const [aberto, setAberto] = useState<{ registro: Registro | null; tipo: Tipo } | null>(null);

  // Atalhos da pesquisa global: ?novo=1 e ?abrir=ID (o tipo vem do endereço).
  useEffect(() => {
    const abrir = params.get('abrir');
    if (params.get('novo') && podeEditar) setAberto({ registro: null, tipo: tipoDaRota });
    else if (abrir) api.get<Registro>(`${ENDPOINT[tipoDaRota]}/${Number(abrir)}`).then((r) => setAberto({ registro: r, tipo: tipoDaRota })).catch(() => {});
    if (params.get('novo') || abrir) setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const carregar = useCallback(async () => {
    const q = new URLSearchParams({ situacao, ...(busca ? { busca } : {}) });
    const [cs, fs] = await Promise.all([
      filtro !== 'fornecedores' ? api.get<Registro[]>(`${ENDPOINT.cliente}?${q}`) : Promise.resolve([]),
      filtro !== 'clientes' ? api.get<Registro[]>(`${ENDPOINT.fornecedor}?${q}`) : Promise.resolve([]),
    ]);
    const todos: Item[] = [...cs.map((r) => ({ ...r, _tipo: 'cliente' as const })), ...fs.map((r) => ({ ...r, _tipo: 'fornecedor' as const }))];
    todos.sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
    setLista(todos);
  }, [filtro, busca, situacao]);

  useEffect(() => {
    const t = setTimeout(carregar, 250);
    return () => clearTimeout(t);
  }, [carregar]);

  const novo = () => setAberto({ registro: null, tipo: filtro === 'fornecedores' ? 'fornecedor' : 'cliente' });
  const tipo = aberto?.tipo ?? 'cliente';

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>Clientes e fornecedores</h1>
          <p className="sub">Todos os cadastros de pessoas e empresas num lugar só.</p>
        </div>
        {podeEditar && <button onClick={novo}><Plus size={16} /> Novo cadastro</button>}
      </div>

      <div className="barra-ferramentas">
        <div className="abas">
          {([['todos', 'Todos'], ['clientes', 'Clientes'], ['fornecedores', 'Fornecedores']] as const).map(([v, r]) => (
            <button key={v} className={filtro === v ? 'ativa' : ''} onClick={() => setFiltro(v)}>{r}</button>
          ))}
        </div>
        <div className="campo-icone">
          <Search size={16} />
          <input type="search" placeholder="Buscar nome, documento, cidade…  (atalho: /)" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar" />
        </div>
        <select value={situacao} onChange={(e) => setSituacao(e.target.value as typeof situacao)} aria-label="Situação">
          <option value="ativos">Ativos</option>
          <option value="inativos">Inativos</option>
          <option value="todos">Todos</option>
        </select>
      </div>

      {!lista ? (
        <div className="cartao vazio">Carregando…</div>
      ) : lista.length === 0 ? (
        <div className="cartao estado-vazio">
          <Inbox size={32} />
          <strong>{busca ? 'Nada encontrado' : 'Nenhum cadastro por aqui'}</strong>
          {busca ? 'Tente outro termo de busca.' : 'Cadastre o primeiro cliente ou fornecedor.'}
          {!busca && podeEditar && <div><button className="secundario" onClick={novo}><Plus size={15} /> Novo cadastro</button></div>}
        </div>
      ) : (
        <table className="tabela clicavel">
          <thead>
            <tr><th>Nome</th><th>Tipo</th><th>CPF / CNPJ</th><th>Contato</th><th>Cidade</th></tr>
          </thead>
          <tbody>
            {lista.map((r) => (
              <tr key={`${r._tipo}-${r.id}`} className={r.ativo ? '' : 'inativo'} tabIndex={0}
                onClick={() => setAberto({ registro: r, tipo: r._tipo })} onKeyDown={(e) => e.key === 'Enter' && setAberto({ registro: r, tipo: r._tipo })}>
                <td><strong>{r.nome}</strong>{(r.nome_fantasia || r.categoria) && <small className="linha2">{[r.nome_fantasia, r.categoria && `Fornece: ${r.categoria}`].filter(Boolean).join(' · ')}</small>}</td>
                <td>
                  <span className={`etiqueta-tipo ${r._tipo}`}>
                    {r._tipo === 'cliente' ? <UserRound size={13} /> : <Truck size={13} />}
                    {r._tipo === 'cliente' ? 'Cliente' : 'Fornecedor'}
                  </span>
                </td>
                <td>{formatarDocumento(r.documento) || '—'}</td>
                <td>{[r.contato, r.whatsapp || r.telefone].filter(Boolean).join(' · ') || '—'}</td>
                <td>{r.cidade ? `${r.cidade}${r.uf ? '/' + r.uf : ''}` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {lista && <p className="rodape-lista">{lista.length} {lista.length === 1 ? 'registro' : 'registros'}</p>}

      {aberto && (
        <Formulario
          key={aberto.registro ? `${aberto.tipo}-${aberto.registro.id}` : 'novo'}
          titulo="Clientes e fornecedores"
          singular={tipo}
          endpoint={ENDPOINT[tipo]}
          campos={CAMPOS[tipo]}
          colunas={[]}
          padrao={{ tipo_pessoa: tipo === 'fornecedor' ? 'J' : 'F' }}
          registro={aberto.registro}
          somenteLeitura={!podeEditar}
          aoFechar={() => setAberto(null)}
          aoSalvar={() => {
            setAberto(null);
            carregar();
          }}
          topo={
            <div className="escolha-tipo">
              <span>Este cadastro é de um</span>
              <div className="segmentado">
                {(['cliente', 'fornecedor'] as const).map((t) => (
                  <button key={t} type="button" className={tipo === t ? 'ativa' : ''} disabled={!!aberto.registro && tipo !== t}
                    onClick={() => setAberto({ ...aberto, tipo: t })}>
                    {t === 'cliente' ? <UserRound size={15} /> : <Truck size={15} />} {t === 'cliente' ? 'Cliente' : 'Fornecedor'}
                  </button>
                ))}
              </div>
            </div>
          }
        />
      )}
    </>
  );
}
