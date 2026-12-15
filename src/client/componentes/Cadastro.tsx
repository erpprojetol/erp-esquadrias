import { useCallback, useEffect, useMemo, useState, type ComponentType, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CreditCard, Inbox, MapPin, Phone, Plus, Ruler, Search, StickyNote, X } from 'lucide-react';
import { api, ErroApi } from '../api';
import { avisar } from './Toast';
import { useEu } from '../App';
import { centavosParaTexto, lerDinheiro, lerNumero, numeroParaTexto } from '../formato';

export type Registro = Record<string, any> & { id: number; ativo: number };

export interface Opcao {
  valor: string;
  rotulo: string;
}

export interface Campo {
  nome: string;
  rotulo: string;
  tipo?: 'texto' | 'numero' | 'inteiro' | 'dinheiro' | 'selecao' | 'textarea' | 'email';
  obrigatorio?: boolean;
  opcoes?: Opcao[];
  /** Carrega opções de outro cadastro (ex.: linhas, fornecedores). */
  opcoesDe?: { endpoint: string; rotulo: (r: Registro) => string };
  largura?: 'inteira' | 'metade' | 'terco';
  ajuda?: string;
  placeholder?: string;
  mostrarSe?: (valores: Record<string, any>) => boolean;
  secao?: string;
  /** Mostra as opções como botões lado a lado (poucas opções). */
  segmentado?: boolean;
}

const ICONES_SECAO: Record<string, ComponentType<{ size?: number }>> = {
  Contato: Phone,
  Endereço: MapPin,
  Observações: StickyNote,
  'Compra e custo': CreditCard,
  Medidas: Ruler,
  'Limites de medida': Ruler,
};

export interface Coluna {
  rotulo: string;
  valor: (r: Registro) => ReactNode;
  alinhar?: 'direita';
}

interface Props {
  titulo: string;
  subtitulo?: string;
  endpoint: string;
  singular: string;
  colunas: Coluna[];
  campos: Campo[];
  padrao: Record<string, any>;
  /** Ações extras no rodapé do formulário de um registro existente. */
  acoesExtras?: (r: Registro) => ReactNode;
  filtros?: { nome: string; rotulo: string; opcoes: Opcao[] }[];
  /** Ícone do estado vazio. */
  icone?: ComponentType<{ size?: number }>;
}

export function Cadastro(p: Props) {
  const eu = useEu();
  const podeEditar = eu.permissoes.cadastros === 'escrita';
  const [lista, setLista] = useState<Registro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState('');
  const [situacao, setSituacao] = useState<'ativos' | 'inativos' | 'todos'>('ativos');
  const [filtros, setFiltros] = useState<Record<string, string>>({});
  const [aberto, setAberto] = useState<Registro | 'novo' | null>(null);
  const [params, setParams] = useSearchParams();

  // Atalhos vindos da pesquisa global: ?novo=1 abre o formulário; ?abrir=ID abre um registro.
  useEffect(() => {
    const abrir = params.get('abrir');
    if (params.get('novo') && podeEditar) setAberto('novo');
    else if (abrir) api.get<Registro>(`${p.endpoint}/${Number(abrir)}`).then(setAberto).catch(() => {});
    if (params.get('novo') || abrir) setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const carregar = useCallback(() => {
    const q = new URLSearchParams({ situacao, ...(busca ? { busca } : {}), ...Object.fromEntries(Object.entries(filtros).filter(([, v]) => v)) });
    return api.get<Registro[]>(`${p.endpoint}?${q}`).then((r) => {
      setLista(r);
      setCarregando(false);
    });
  }, [p.endpoint, busca, situacao, filtros]);

  useEffect(() => {
    const t = setTimeout(carregar, 250);
    return () => clearTimeout(t);
  }, [carregar]);

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>{p.titulo}</h1>
          {p.subtitulo && <p className="sub">{p.subtitulo}</p>}
        </div>
        {podeEditar && <button onClick={() => setAberto('novo')}><Plus size={16} /> Novo {p.singular}</button>}
      </div>

      <div className="barra-ferramentas">
        <div className="campo-icone">
          <Search size={16} />
          <input type="search" placeholder="Buscar…  (atalho: /)" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar" />
        </div>
        {p.filtros?.map((f) => (
          <select key={f.nome} value={filtros[f.nome] ?? ''} onChange={(e) => setFiltros({ ...filtros, [f.nome]: e.target.value })} aria-label={f.rotulo}>
            <option value="">{f.rotulo}: todos</option>
            {f.opcoes.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
          </select>
        ))}
        <select value={situacao} onChange={(e) => setSituacao(e.target.value as typeof situacao)} aria-label="Situação">
          <option value="ativos">Ativos</option>
          <option value="inativos">Inativos</option>
          <option value="todos">Todos</option>
        </select>
      </div>

      {carregando ? (
        <div className="cartao vazio">Carregando…</div>
      ) : lista.length === 0 ? (
        <div className="cartao estado-vazio">
          {(() => { const Ic = p.icone ?? Inbox; return <Ic size={32} />; })()}
          <strong>{busca ? 'Nada encontrado' : `Nenhum ${p.singular} por aqui`}</strong>
          {busca ? 'Tente outro termo de busca.' : situacao === 'ativos' ? `Cadastre o primeiro ${p.singular} para começar.` : 'Nada nesta situação.'}
          {!busca && podeEditar && situacao === 'ativos' && (
            <div><button className="secundario" onClick={() => setAberto('novo')}><Plus size={15} /> Cadastrar {p.singular}</button></div>
          )}
        </div>
      ) : (
        <table className="tabela clicavel">
          <thead>
            <tr>{p.colunas.map((c) => <th key={c.rotulo} className={c.alinhar}>{c.rotulo}</th>)}</tr>
          </thead>
          <tbody>
            {lista.map((r) => (
              <tr key={r.id} className={r.ativo ? '' : 'inativo'} onClick={() => setAberto(r)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setAberto(r)}>
                {p.colunas.map((c) => <td key={c.rotulo} className={c.alinhar}>{c.valor(r)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="rodape-lista">{lista.length} {lista.length === 1 ? 'registro' : 'registros'}</p>

      {aberto && (
        <Formulario
          {...p}
          registro={aberto === 'novo' ? null : aberto}
          somenteLeitura={!podeEditar}
          aoFechar={() => setAberto(null)}
          aoSalvar={() => {
            setAberto(null);
            carregar();
          }}
        />
      )}
    </>
  );
}

function valorInicial(c: Campo, v: any): string {
  if (v == null) return '';
  if (c.tipo === 'dinheiro') return centavosParaTexto(v);
  if (c.tipo === 'numero' || c.tipo === 'inteiro') return numeroParaTexto(v);
  return String(v);
}

export function Formulario(
  p: Props & { registro: Registro | null; somenteLeitura: boolean; aoFechar: () => void; aoSalvar: () => void; topo?: ReactNode },
) {
  const [valores, setValores] = useState<Record<string, string>>(() =>
    Object.fromEntries(p.campos.map((c) => [c.nome, valorInicial(c, p.registro ? p.registro[c.nome] : p.padrao[c.nome])])),
  );
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [opcoesRemotas, setOpcoesRemotas] = useState<Record<string, Opcao[]>>({});

  useEffect(() => {
    for (const c of p.campos) {
      if (!c.opcoesDe) continue;
      api.get<Registro[]>(`${c.opcoesDe.endpoint}?situacao=ativos`).then((rs) =>
        setOpcoesRemotas((o) => ({ ...o, [c.nome]: rs.map((r) => ({ valor: String(r.id), rotulo: c.opcoesDe!.rotulo(r) })) })),
      );
    }
  }, [p.campos]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && p.aoFechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [p]);

  // CEP com 8 dígitos: busca o endereço e preenche rua, bairro, cidade e UF.
  const cep = (valores.cep ?? '').replace(/\D/g, '');
  useEffect(() => {
    if (cep.length !== 8 || p.somenteLeitura || !p.campos.some((c) => c.nome === 'logradouro')) return;
    api
      .get<{ logradouro: string; bairro: string; cidade: string; uf: string }>(`/busca/cep/${cep}`)
      .then((e) =>
        setValores((v) => ({
          ...v,
          logradouro: e.logradouro || v.logradouro,
          bairro: e.bairro || v.bairro,
          cidade: e.cidade || v.cidade,
          uf: e.uf || v.uf,
        })),
      )
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cep]);

  const visiveis = useMemo(() => p.campos.filter((c) => !c.mostrarSe || c.mostrarSe(valores)), [p.campos, valores]);

  function montarPayload(): Record<string, any> | null {
    const out: Record<string, any> = {};
    const errosLocais: Record<string, string> = {};
    for (const c of visiveis) {
      const v = valores[c.nome] ?? '';
      let convertido: any = v.trim() === '' ? null : v;
      if (c.tipo === 'dinheiro') convertido = lerDinheiro(v) ?? (c.obrigatorio ? NaN : 0);
      if (c.tipo === 'numero' || c.tipo === 'inteiro') convertido = lerNumero(v);
      if (Number.isNaN(convertido)) errosLocais[c.nome] = 'Valor inválido';
      else if (c.obrigatorio && (convertido == null || convertido === '')) errosLocais[c.nome] = 'Obrigatório';
      if (c.tipo === 'selecao' && c.opcoesDe && convertido != null) convertido = Number(convertido);
      out[c.nome] = convertido;
    }
    // Campos ocultos vão como nulos para não deixar valor antigo para trás.
    for (const c of p.campos) if (!(c.nome in out) && c.tipo !== 'selecao') out[c.nome] = null;
    setErros(errosLocais);
    return Object.keys(errosLocais).length ? null : out;
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const payload = montarPayload();
    if (!payload) return;
    setSalvando(true);
    setErroGeral(null);
    try {
      if (p.registro) await api.put(`${p.endpoint}/${p.registro.id}`, payload);
      else await api.post(p.endpoint, payload);
      avisar(p.registro ? 'Alterações salvas.' : `${p.singular[0].toUpperCase() + p.singular.slice(1)} cadastrado.`);
      p.aoSalvar();
    } catch (err) {
      if (err instanceof ErroApi) {
        setErroGeral(err.message);
        if (err.detalhes) setErros(Object.fromEntries(err.detalhes.map((d) => [d.campo, d.mensagem])));
      } else setErroGeral('Erro inesperado.');
    } finally {
      setSalvando(false);
    }
  }

  async function alternarAtivo() {
    if (!p.registro) return;
    const desativar = !!p.registro.ativo;
    if (desativar && !confirm(`Inativar este ${p.singular}? Ele deixa de aparecer nas listas, mas o histórico é mantido.`)) return;
    await api.patch(`${p.endpoint}/${p.registro.id}/ativo`, { ativo: !desativar });
    avisar(desativar ? 'Registro inativado.' : 'Registro reativado.');
    p.aoSalvar();
  }

  let secaoAtual: string | undefined;
  return (
    <div className="painel-fundo" onMouseDown={(e) => e.target === e.currentTarget && p.aoFechar()}>
      <form className="painel" onSubmit={salvar} role="dialog" aria-modal="true" aria-label={p.singular}>
        <header>
          <div>
            <h2>{p.registro ? `Editar ${p.singular}` : `Novo ${p.singular}`}</h2>
            <p>Campos com * são obrigatórios.</p>
          </div>
          <button type="button" className="fechar" onClick={p.aoFechar} aria-label="Fechar"><X size={18} /></button>
        </header>
        <div className="painel-corpo">
          {p.topo}
          {erroGeral && <div className="aviso erro">{erroGeral}</div>}
          {p.registro && !p.registro.ativo && <div className="aviso">Este registro está inativo.</div>}
          <div className="grade-campos">
            {visiveis.map((c) => {
              const IcSecao = c.secao ? ICONES_SECAO[c.secao] : undefined;
              const titulo =
                c.secao && c.secao !== secaoAtual
                  ? ((secaoAtual = c.secao), <h3 key={'s' + c.secao} className="secao">{IcSecao && <IcSecao size={15} />}{c.secao}</h3>)
                  : null;
              const opts = c.opcoes ?? opcoesRemotas[c.nome] ?? [];
              const comum = {
                id: `campo-${c.nome}`,
                value: valores[c.nome] ?? '',
                disabled: p.somenteLeitura,
                'aria-invalid': !!erros[c.nome],
                onChange: (e: { target: { value: string } }) => setValores({ ...valores, [c.nome]: e.target.value }),
              };
              return [
                titulo,
                <label key={c.nome} htmlFor={comum.id} className={`campo ${c.largura ?? 'metade'} ${erros[c.nome] ? 'com-erro' : ''}`}>
                  <span>
                    {c.rotulo}
                    {c.obrigatorio && <span className="obrig"> *</span>}
                  </span>
                  {c.tipo === 'selecao' && c.segmentado ? (
                    <div className="segmentado" role="radiogroup" aria-label={c.rotulo}>
                      {opts.map((o) => (
                        <button
                          type="button"
                          key={o.valor}
                          role="radio"
                          aria-checked={valores[c.nome] === o.valor}
                          className={valores[c.nome] === o.valor ? 'ativa' : ''}
                          disabled={p.somenteLeitura}
                          onClick={() => setValores({ ...valores, [c.nome]: o.valor })}
                        >
                          {o.rotulo}
                        </button>
                      ))}
                    </div>
                  ) : c.tipo === 'selecao' ? (
                    <select {...comum}>
                      {!c.obrigatorio && <option value="">—</option>}
                      {opts.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
                    </select>
                  ) : c.tipo === 'textarea' ? (
                    <textarea {...comum} rows={3} maxLength={2000} />
                  ) : (
                    <input
                      {...comum}
                      type={c.tipo === 'email' ? 'email' : 'text'}
                      inputMode={c.tipo === 'dinheiro' || c.tipo === 'numero' ? 'decimal' : c.tipo === 'inteiro' ? 'numeric' : undefined}
                      placeholder={c.placeholder ?? (c.tipo === 'dinheiro' ? '0,00' : undefined)}
                    />
                  )}
                  {erros[c.nome] ? <small className="erro-campo">{erros[c.nome]}</small> : c.nome === 'cep' && !p.somenteLeitura ? <small>Preenche o endereço automaticamente</small> : c.ajuda && <small>{c.ajuda}</small>}
                </label>,
              ];
            })}
          </div>
        </div>
        <footer>
          {p.registro && !p.somenteLeitura && (
            <button type="button" className="secundario" onClick={alternarAtivo}>
              {p.registro.ativo ? 'Inativar' : 'Reativar'}
            </button>
          )}
          {p.registro && p.acoesExtras?.(p.registro)}
          <span className="espaco" />
          <button type="button" className="secundario" onClick={p.aoFechar}>Cancelar</button>
          {!p.somenteLeitura && <button type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>}
        </footer>
      </form>
    </div>
  );
}
