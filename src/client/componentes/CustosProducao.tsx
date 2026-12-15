import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Coins, Plus, X } from 'lucide-react';
import { api, ErroApi } from '../api';
import { centavosParaTexto, dinheiro, lerDinheiro, lerNumero, numero, ROTULOS } from '../formato';
import { dataBR, ROTULO_ETAPA } from './Modal';
import { avisar } from './Toast';

interface Material {
  id: number;
  codigo: string;
  descricao: string;
  categoria: keyof typeof ROTULOS.categoria;
  unidade_compra: string;
  custo_centavos: number;
  peso_kg_m: number | null;
  comprimento_barra_mm: number | null;
}

export interface Apontamento {
  id: number;
  pedido_id: number;
  pedido_numero?: string;
  cliente_nome?: string;
  obra_nome?: string | null;
  data: string;
  material_id: number | null;
  material_codigo: string | null;
  descricao: string;
  quantidade: number;
  unidade: string;
  valor_unit_centavos: number;
  valor_total_centavos: number;
  linha_custo: string;
  etapa: string | null;
  observacao: string | null;
  usuario_nome: string | null;
}

export const LINHAS_CUSTO: Record<string, string> = {
  perfis: 'Perfis',
  vidros: 'Vidros',
  ferragens: 'Ferragens e acessórios',
  insumos: 'Insumos (tinta, selante, parafusos…)',
  mao_obra: 'Mão de obra / serviços',
  obra: 'Despesas de obra',
  outros: 'Outros',
};

export const UNIDADES: Record<string, string> = { m: 'metros', kg: 'kg', barra: 'barras', m2: 'm²', un: 'unidades', par: 'pares', cx: 'caixas', kit: 'kits', l: 'litros', h: 'horas', serv: 'serviço' };

/** Mesma regra do servidor: converte o custo de compra para a unidade lançada. */
function precoPorUnidade(m: Material, u: string): number | null {
  if (u === m.unidade_compra) return m.custo_centavos;
  if (u === 'm') {
    if (m.unidade_compra === 'kg' && m.peso_kg_m) return m.custo_centavos * m.peso_kg_m;
    if (m.unidade_compra === 'barra' && m.comprimento_barra_mm) return (m.custo_centavos * 1000) / m.comprimento_barra_mm;
  }
  if (u === 'barra' && m.comprimento_barra_mm) {
    if (m.unidade_compra === 'kg' && m.peso_kg_m) return (m.custo_centavos * m.peso_kg_m * m.comprimento_barra_mm) / 1000;
    if (m.unidade_compra === 'm') return (m.custo_centavos * m.comprimento_barra_mm) / 1000;
  }
  if (u === 'kg' && m.peso_kg_m) {
    if (m.unidade_compra === 'm') return m.custo_centavos / m.peso_kg_m;
    if (m.unidade_compra === 'barra' && m.comprimento_barra_mm) return m.custo_centavos / ((m.peso_kg_m * m.comprimento_barra_mm) / 1000);
  }
  return null;
}

const unidadesDoMaterial = (m: Material) => Object.keys(UNIDADES).filter((u) => precoPorUnidade(m, u) != null);

let cacheMateriais: Promise<Material[]> | null = null;
const carregarMateriais = () => (cacheMateriais ??= api.get<Material[]>('/cadastros/materiais?situacao=ativos&limite=1000').catch(() => []));

/** Formulário rápido para lançar um custo (material do cadastro ou item avulso). */
export function FormApontamento({ pedidoId, pedidos, aoLancar }: { pedidoId?: number; pedidos?: { id: number; rotulo: string }[]; aoLancar: () => void }) {
  const [materiais, setMateriais] = useState<Material[]>([]);
  const [avulso, setAvulso] = useState(false);
  const [f, setF] = useState({ pedido: pedidoId ? String(pedidoId) : '', material: '', descricao: '', linha: 'insumos', quantidade: '', unidade: 'un', unit: '', total: '', data: new Date().toLocaleDateString('en-CA'), obs: '' });
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const refQtd = useRef<HTMLInputElement>(null);

  useEffect(() => {
    carregarMateriais().then(setMateriais);
  }, []);

  const mat = materiais.find((m) => String(m.id) === f.material);
  const porCategoria = useMemo(() => {
    const g: Record<string, Material[]> = {};
    for (const m of materiais) (g[m.categoria] ??= []).push(m);
    return g;
  }, [materiais]);

  const escolherMaterial = (id: string) => {
    const m = materiais.find((x) => String(x.id) === id);
    if (!m) return setF({ ...f, material: '' });
    const un = m.categoria === 'perfil' && precoPorUnidade(m, 'm') != null ? 'm' : m.unidade_compra;
    setF({ ...f, material: id, unidade: un, unit: centavosParaTexto(Math.round(precoPorUnidade(m, un) ?? 0)), total: '' });
    setTimeout(() => refQtd.current?.focus(), 0);
  };
  const mudarUnidade = (u: string) => {
    const p = mat ? precoPorUnidade(mat, u) : null;
    setF({ ...f, unidade: u, unit: p != null ? centavosParaTexto(Math.round(p)) : f.unit, total: '' });
  };

  const qtd = lerNumero(f.quantidade);
  const unit = lerDinheiro(f.unit);
  const totalDigitado = lerDinheiro(f.total);
  const totalCalc = totalDigitado ?? (qtd && unit != null && !Number.isNaN(unit) ? Math.round(qtd * unit) : null);

  async function lancar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!f.pedido) return setErro('Escolha o pedido.');
    if (!qtd || Number.isNaN(qtd)) return setErro('Informe a quantidade.');
    if ([unit, totalDigitado].some((v) => v != null && Number.isNaN(v))) return setErro('Confira os valores.');
    if (!avulso && !mat) return setErro('Escolha o material.');
    if (avulso && !f.descricao.trim()) return setErro('Descreva o item.');
    if (unit == null && totalDigitado == null && avulso) return setErro('Informe o valor unitário ou o total.');
    setEnviando(true);
    try {
      await api.post('/custos/apontamentos', {
        pedido_id: Number(f.pedido),
        data: f.data,
        material_id: avulso ? null : Number(f.material),
        descricao: avulso ? f.descricao : null,
        quantidade: qtd,
        unidade: f.unidade,
        valor_unit_centavos: totalDigitado != null ? null : unit,
        valor_total_centavos: totalDigitado,
        linha_custo: avulso ? f.linha : null,
        observacao: f.obs,
      });
      avisar(`Custo lançado: ${dinheiro(totalCalc ?? 0)}`);
      setF({ ...f, material: '', descricao: '', quantidade: '', unit: '', total: '', obs: '' });
      aoLancar();
    } catch (err) {
      setErro(err instanceof ErroApi ? [err.message, ...(err.detalhes?.map((d) => d.mensagem) ?? [])].join(' ') : 'Erro ao lançar.');
    } finally {
      setEnviando(false);
    }
  }

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const unidades = !avulso && mat ? unidadesDoMaterial(mat) : Object.keys(UNIDADES);

  return (
    <form className="form-apontamento" onSubmit={lancar}>
      <div className="segmentado pequeno">
        <button type="button" className={!avulso ? 'ativa' : ''} onClick={() => setAvulso(false)}>Material do cadastro</button>
        <button type="button" className={avulso ? 'ativa' : ''} onClick={() => setAvulso(true)}>Item avulso</button>
      </div>
      {erro && <div className="aviso erro">{erro}</div>}
      <div className="linha-apontamento">
        {pedidos && (
          <label className="l-pedido">
            Pedido
            <select value={f.pedido} onChange={set('pedido')} required>
              <option value="">Escolha…</option>
              {pedidos.map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}
            </select>
          </label>
        )}
        {!avulso ? (
          <label className="l-item">
            Material
            <select value={f.material} onChange={(e) => escolherMaterial(e.target.value)} required>
              <option value="">Escolha…</option>
              {Object.entries(porCategoria).map(([cat, ms]) => (
                <optgroup key={cat} label={ROTULOS.categoria[cat as keyof typeof ROTULOS.categoria]}>
                  {ms.map((m) => <option key={m.id} value={m.id}>{m.codigo} · {m.descricao}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
        ) : (
          <>
            <label className="l-item">
              Descrição
              <input value={f.descricao} onChange={set('descricao')} placeholder="Ex.: Tinta eletrostática preta" maxLength={200} />
            </label>
            <label className="l-tipo">
              Tipo de custo
              <select value={f.linha} onChange={set('linha')}>
                {Object.entries(LINHAS_CUSTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
          </>
        )}
        <label className="l-qtd">
          Quantidade
          <input ref={refQtd} value={f.quantidade} onChange={set('quantidade')} inputMode="decimal" placeholder="0" />
        </label>
        <label className="l-un">
          Unidade
          <select value={f.unidade} onChange={(e) => mudarUnidade(e.target.value)}>
            {unidades.map((u) => <option key={u} value={u}>{UNIDADES[u]}</option>)}
          </select>
        </label>
        <label className="l-valor">
          Valor por {f.unidade === 'm2' ? 'm²' : f.unidade === 'serv' ? 'serviço' : f.unidade} (R$)
          <input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value, total: '' })} inputMode="decimal" placeholder="0,00" />
        </label>
        <label className="l-valor">
          Total (R$)
          <input value={f.total !== '' ? f.total : totalCalc != null ? centavosParaTexto(totalCalc) : ''} onChange={(e) => setF({ ...f, total: e.target.value })} inputMode="decimal" placeholder="0,00" />
        </label>
        <label className="l-data">
          Data
          <input type="date" value={f.data} onChange={set('data')} />
        </label>
        <button type="submit" disabled={enviando}><Plus size={16} /> Lançar</button>
      </div>
      {mat && !avulso && (
        <small className="suave">
          Custo de compra: {dinheiro(mat.custo_centavos)}/{ROTULOS.unidade[mat.unidade_compra as keyof typeof ROTULOS.unidade]}
          {mat.peso_kg_m ? ` · ${numero(mat.peso_kg_m)} kg/m` : ''}
          {mat.comprimento_barra_mm ? ` · barra de ${numero(mat.comprimento_barra_mm / 1000)} m` : ''}. O valor pode ser ajustado.
        </small>
      )}
    </form>
  );
}

/** Lista de custos lançados, com totais por tipo de custo. */
export function ListaApontamentos({ itens, podeRemover, mostrarPedido, aoMudar }: { itens: Apontamento[]; podeRemover: boolean; mostrarPedido?: boolean; aoMudar: () => void }) {
  const total = itens.reduce((s, a) => s + a.valor_total_centavos, 0);
  const porLinha = Object.entries(
    itens.reduce<Record<string, number>>((acc, a) => ((acc[a.linha_custo] = (acc[a.linha_custo] ?? 0) + a.valor_total_centavos), acc), {}),
  ).sort((a, b) => b[1] - a[1]);

  async function remover(a: Apontamento) {
    if (!confirm(`Remover "${a.descricao}" (${dinheiro(a.valor_total_centavos)})?`)) return;
    await api.delete(`/custos/apontamentos/${a.id}`);
    avisar('Lançamento removido.');
    aoMudar();
  }

  if (!itens.length)
    return (
      <div className="estado-vazio" style={{ padding: '1.5rem' }}>
        <Coins size={28} />
        <strong>Nenhum custo lançado ainda</strong>
        Lance os materiais e serviços usados: metros de perfil, vidro, tinta, parafusos, mão de obra…
      </div>
    );

  return (
    <>
      <div className="chips-total">
        {porLinha.map(([l, v]) => (
          <span key={l} className="meta">{LINHAS_CUSTO[l]?.split(' (')[0] ?? l}: <b>{dinheiro(v)}</b></span>
        ))}
        <span className="meta total">Total: <b>{dinheiro(total)}</b></span>
      </div>
      <table className="tabela compacta">
        <thead>
          <tr>
            <th>Data</th>
            {mostrarPedido && <th>Pedido</th>}
            <th>Item</th>
            <th className="direita">Quantidade</th>
            <th className="direita">Valor un.</th>
            <th className="direita">Total</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {itens.map((a) => (
            <tr key={a.id}>
              <td>{dataBR(a.data)}</td>
              {mostrarPedido && (
                <td><Link to={`/pedidos/${a.pedido_id}`}>{a.pedido_numero}</Link><small className="linha2">{a.cliente_nome}</small></td>
              )}
              <td>
                {a.descricao}
                <small className="linha2">
                  {[LINHAS_CUSTO[a.linha_custo]?.split(' (')[0], a.etapa && `na ${ROTULO_ETAPA[a.etapa]?.toLowerCase()}`, a.usuario_nome, a.observacao].filter(Boolean).join(' · ')}
                </small>
              </td>
              <td className="direita">{numero(a.quantidade)} {UNIDADES[a.unidade] ?? a.unidade}</td>
              <td className="direita suave">{dinheiro(a.valor_unit_centavos)}</td>
              <td className="direita"><strong>{dinheiro(a.valor_total_centavos)}</strong></td>
              <td className="direita">{podeRemover && <button className="icone remover" onClick={() => remover(a)} aria-label="Remover"><X size={15} /></button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** Bloco completo para a página do pedido. */
export function CustosDoPedido({ pedidoId, podeEditar, custoOrcado, aoMudar }: { pedidoId: number; podeEditar: boolean; custoOrcado: number; aoMudar?: () => void }) {
  const [itens, setItens] = useState<Apontamento[] | null>(null);
  const ler = () => api.get<{ apontamentos: Apontamento[] }>(`/custos/apontamentos?pedido_id=${pedidoId}`).then((r) => setItens(r.apontamentos));
  const carregar = () => {
    ler();
    aoMudar?.();
  };
  useEffect(() => {
    ler();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedidoId]);
  const total = itens?.reduce((s, a) => s + a.valor_total_centavos, 0) ?? 0;
  return (
    <section className="cartao">
      <div className="cartao-titulo">
        <h2 className="icone-texto"><Coins size={17} /> Custos da produção</h2>
        <span className="suave pequeno">
          Lançado na produção: <b>{dinheiro(total)}</b> · custo orçado {dinheiro(custoOrcado)}
        </span>
      </div>
      {podeEditar && <FormApontamento pedidoId={pedidoId} aoLancar={carregar} />}
      {itens && <ListaApontamentos itens={itens} podeRemover={podeEditar} aoMudar={carregar} />}
    </section>
  );
}
