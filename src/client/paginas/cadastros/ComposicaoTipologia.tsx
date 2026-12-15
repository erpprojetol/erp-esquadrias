import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ErroApi } from '../../api';
import { useEu } from '../../App';
import { dinheiro, lerNumero, numero, numeroParaTexto, ROTULOS } from '../../formato';

interface Material {
  id: number;
  codigo: string;
  descricao: string;
  categoria: keyof typeof ROTULOS.categoria;
  unidade_compra: keyof typeof ROTULOS.unidade;
  custo_centavos: number;
  ativo: number;
}

interface Item {
  chave: string;
  posicao: string;
  material_id: number | '';
  qtd_formula: string;
  comprimento_formula: string;
  largura_formula: string;
  perda: string;
}

interface Calculo {
  itens: {
    posicao: string | null;
    material_codigo: string;
    material_descricao: string;
    quantidade: number;
    comprimento_mm: number | null;
    largura_mm: number | null;
    consumo: number;
    unidade: keyof typeof ROTULOS.unidade;
    custo_centavos: number;
    erro?: string;
  }[];
  material_centavos: number;
  mao_obra_centavos: number;
  total_centavos: number;
  avisos: string[];
}

let seq = 0;
const novaChave = () => `i${++seq}`;
const itemVazio = (): Item => ({ chave: novaChave(), posicao: '', material_id: '', qtd_formula: '1', comprimento_formula: '', largura_formula: '', perda: '0' });

/** Quais medidas fazem sentido para cada categoria de material. */
const medidas = (cat?: string) => ({
  comprimento: cat === 'perfil' || cat === 'vidro' || cat === 'insumo' || cat === 'componente',
  largura: cat === 'vidro',
});

export function ComposicaoTipologia() {
  const { id } = useParams();
  const eu = useEu();
  const podeEditar = eu.permissoes.cadastros === 'escrita';
  const [tip, setTip] = useState<any>(null);
  const [materiais, setMateriais] = useState<Material[]>([]);
  const [itens, setItens] = useState<Item[]>([]);
  const [alterado, setAlterado] = useState(false);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [errosItens, setErrosItens] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [medida, setMedida] = useState({ largura: '1500', altura: '1200' });
  const [calculo, setCalculo] = useState<Calculo | null>(null);

  useEffect(() => {
    api.get(`/cadastros/tipologias/${id}`).then(setTip);
    api.get<Material[]>('/cadastros/materiais?situacao=todos&limite=1000').then(setMateriais);
    api.get<any[]>(`/cadastros/tipologias/${id}/itens`).then((rs) =>
      setItens(
        rs.map((r) => ({
          chave: novaChave(),
          posicao: r.posicao ?? '',
          material_id: r.material_id,
          qtd_formula: r.qtd_formula,
          comprimento_formula: r.comprimento_formula ?? '',
          largura_formula: r.largura_formula ?? '',
          perda: numeroParaTexto(r.perda_percentual),
        })),
      ),
    );
  }, [id]);

  const porId = useMemo(() => new Map(materiais.map((m) => [m.id, m])), [materiais]);
  const porCategoria = useMemo(() => {
    const g: Record<string, Material[]> = {};
    for (const m of materiais) (g[m.categoria] ??= []).push(m);
    return g;
  }, [materiais]);

  const mudar = (chave: string, campo: keyof Item, valor: string | number) => {
    setItens((its) => its.map((i) => (i.chave === chave ? { ...i, [campo]: valor } : i)));
    setAlterado(true);
  };
  const mover = (idx: number, dir: -1 | 1) => {
    setItens((its) => {
      const n = [...its];
      const [x] = n.splice(idx, 1);
      n.splice(idx + dir, 0, x);
      return n;
    });
    setAlterado(true);
  };

  async function salvar() {
    setMsg(null);
    setErrosItens({});
    const semMaterial = itens.findIndex((i) => !i.material_id);
    if (semMaterial >= 0) {
      setMsg({ tipo: 'erro', texto: `Escolha o material do item ${semMaterial + 1}.` });
      return;
    }
    setSalvando(true);
    try {
      await api.put(`/cadastros/tipologias/${id}/itens`, {
        itens: itens.map((i) => {
          const cat = porId.get(Number(i.material_id))?.categoria;
          const md = medidas(cat);
          return {
            posicao: i.posicao,
            material_id: Number(i.material_id),
            qtd_formula: i.qtd_formula,
            comprimento_formula: md.comprimento ? i.comprimento_formula : null,
            largura_formula: md.largura ? i.largura_formula : null,
            perda_percentual: lerNumero(i.perda) || 0,
          };
        }),
      });
      setAlterado(false);
      setMsg({ tipo: 'ok', texto: 'Composição salva.' });
      calcular();
    } catch (e) {
      if (e instanceof ErroApi) {
        setMsg({ tipo: 'erro', texto: e.message });
        const errs: Record<string, string> = {};
        for (const d of e.detalhes ?? []) {
          const m = d.campo.match(/^itens\.(\d+)\.(\w+)$/);
          if (m) errs[`${itens[Number(m[1])]?.chave}.${m[2]}`] = d.mensagem;
        }
        setErrosItens(errs);
      }
    } finally {
      setSalvando(false);
    }
  }

  async function calcular() {
    const largura = lerNumero(medida.largura);
    const altura = lerNumero(medida.altura);
    if (!largura || !altura) return;
    try {
      setCalculo(await api.post<Calculo>(`/cadastros/tipologias/${id}/calcular`, { largura, altura }));
    } catch {
      setCalculo(null);
    }
  }

  useEffect(() => {
    calcular();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const erro = (chave: string, campo: string) => errosItens[`${chave}.${campo}`];

  if (!tip) return <div className="cartao vazio">Carregando…</div>;

  return (
    <>
      <p className="trilha">
        <Link to="/cadastros/tipologias">Tipologias</Link> / {tip.codigo}
      </p>
      <div className="cabecalho-pagina">
        <div>
          <h1>{tip.nome}</h1>
          <p className="sub">
            {ROTULOS.abertura[tip.abertura as keyof typeof ROTULOS.abertura]} · {tip.folhas} {tip.folhas === 1 ? 'folha' : 'folhas'}
            {tip.linha_nome && ` · Linha ${tip.linha_nome}`} · Mão de obra {dinheiro(tip.mao_obra_centavos)}
          </p>
        </div>
        {podeEditar && (
          <button onClick={salvar} disabled={salvando || !alterado}>
            {salvando ? 'Salvando…' : alterado ? 'Salvar composição' : 'Salvo'}
          </button>
        )}
      </div>

      {msg && <div className={`aviso ${msg.tipo}`}>{msg.texto}</div>}

      <div className="cartao dica">
        <strong>Como escrever as fórmulas:</strong> use <code>L</code> (largura em mm), <code>A</code> (altura em mm) e <code>F</code> (número de folhas), com <code>+ - * /</code> e parênteses.
        Funções: <code>teto()</code>, <code>piso()</code>, <code>arred(x, casas)</code>, <code>min()</code>, <code>max()</code>. Decimais com ponto. Exemplo: <code>(L - 90) / F + 12</code>.
      </div>

      <div className="tabela-rolavel">
        <table className="tabela composicao">
          <thead>
            <tr>
              <th style={{ width: 36 }}></th>
              <th>Posição</th>
              <th>Material</th>
              <th>Qtd. de peças</th>
              <th>Comprimento / altura (mm)</th>
              <th>Largura (mm)</th>
              <th style={{ width: 80 }}>Perda %</th>
              <th style={{ width: 40 }}></th>
            </tr>
          </thead>
          <tbody>
            {itens.length === 0 && (
              <tr>
                <td colSpan={8} className="vazio">Nenhum item. Adicione os perfis, vidros e ferragens desta tipologia.</td>
              </tr>
            )}
            {itens.map((i, idx) => {
              const mat = i.material_id ? porId.get(Number(i.material_id)) : undefined;
              const md = medidas(mat?.categoria);
              return (
                <tr key={i.chave}>
                  <td className="ordem">
                    <button type="button" className="icone" disabled={!podeEditar || idx === 0} onClick={() => mover(idx, -1)} aria-label="Subir">▲</button>
                    <button type="button" className="icone" disabled={!podeEditar || idx === itens.length - 1} onClick={() => mover(idx, 1)} aria-label="Descer">▼</button>
                  </td>
                  <td><input value={i.posicao} disabled={!podeEditar} onChange={(e) => mudar(i.chave, 'posicao', e.target.value)} placeholder="Ex.: Marco superior" maxLength={100} /></td>
                  <td>
                    <select value={i.material_id} disabled={!podeEditar} onChange={(e) => mudar(i.chave, 'material_id', Number(e.target.value))}>
                      <option value="">Escolha…</option>
                      {Object.entries(porCategoria).map(([cat, ms]) => (
                        <optgroup key={cat} label={ROTULOS.categoria[cat as keyof typeof ROTULOS.categoria]}>
                          {ms
                            .filter((m) => m.ativo || m.id === Number(i.material_id))
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.codigo} · {m.descricao}
                                {m.ativo ? '' : ' (inativo)'}
                              </option>
                            ))}
                        </optgroup>
                      ))}
                    </select>
                    {mat && !mat.ativo && <small className="erro-campo bloco">Material inativo: troque ou reative</small>}
                  </td>
                  <td><CampoFormula valor={i.qtd_formula} erro={erro(i.chave, 'qtd_formula')} disabled={!podeEditar} onChange={(v) => mudar(i.chave, 'qtd_formula', v)} /></td>
                  <td>
                    {md.comprimento ? (
                      <CampoFormula valor={i.comprimento_formula} erro={erro(i.chave, 'comprimento_formula')} disabled={!podeEditar} onChange={(v) => mudar(i.chave, 'comprimento_formula', v)} placeholder={mat?.categoria === 'vidro' ? 'Ex.: A - 80' : 'Ex.: L - 12'} />
                    ) : <span className="na">—</span>}
                  </td>
                  <td>
                    {md.largura ? (
                      <CampoFormula valor={i.largura_formula} erro={erro(i.chave, 'largura_formula')} disabled={!podeEditar} onChange={(v) => mudar(i.chave, 'largura_formula', v)} placeholder="Ex.: (L - 100) / F" />
                    ) : <span className="na">—</span>}
                  </td>
                  <td><input value={i.perda} inputMode="decimal" disabled={!podeEditar} onChange={(e) => mudar(i.chave, 'perda', e.target.value)} /></td>
                  <td>
                    {podeEditar && (
                      <button type="button" className="icone remover" onClick={() => { setItens(itens.filter((x) => x.chave !== i.chave)); setAlterado(true); }} aria-label="Remover item">×</button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {podeEditar && (
        <button type="button" className="secundario adicionar" onClick={() => { setItens([...itens, itemVazio()]); setAlterado(true); }}>
          + Adicionar item
        </button>
      )}
      {materiais.length === 0 && (
        <p className="sub">Nenhum material cadastrado ainda. <Link to="/cadastros/materiais">Cadastre os materiais</Link> primeiro.</p>
      )}

      <section className="cartao simulador">
        <div className="simulador-cabecalho">
          <h2>Simular cálculo</h2>
          <div className="form-linha">
            <label>Largura (mm)<input value={medida.largura} inputMode="numeric" onChange={(e) => setMedida({ ...medida, largura: e.target.value })} /></label>
            <label>Altura (mm)<input value={medida.altura} inputMode="numeric" onChange={(e) => setMedida({ ...medida, altura: e.target.value })} /></label>
            <button type="button" onClick={calcular}>Calcular</button>
          </div>
        </div>
        {alterado && <div className="aviso">O cálculo usa a composição salva. Salve as alterações para simular com elas.</div>}
        {calculo?.avisos.map((a) => <div key={a} className="aviso erro">{a}</div>)}
        {calculo && calculo.itens.length > 0 && (
          <>
            <table className="tabela">
              <thead>
                <tr><th>Item</th><th className="direita">Peças</th><th className="direita">Medida (mm)</th><th className="direita">Consumo</th><th className="direita">Custo</th></tr>
              </thead>
              <tbody>
                {calculo.itens.map((c, k) => (
                  <tr key={k}>
                    <td><strong>{c.posicao || c.material_descricao}</strong><small className="linha2">{c.material_codigo} · {c.material_descricao}</small></td>
                    <td className="direita">{numero(c.quantidade)}</td>
                    <td className="direita">{[c.largura_mm, c.comprimento_mm].filter((x) => x != null).map(numero).join(' × ') || '—'}</td>
                    <td className="direita">{numero(c.consumo)} {ROTULOS.unidade[c.unidade]}</td>
                    <td className="direita">{dinheiro(c.custo_centavos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="totais">
              <div><span>Materiais</span><strong>{dinheiro(calculo.material_centavos)}</strong></div>
              <div><span>Mão de obra</span><strong>{dinheiro(calculo.mao_obra_centavos)}</strong></div>
              <div className="total"><span>Custo total da peça</span><strong>{dinheiro(calculo.total_centavos)}</strong></div>
            </div>
          </>
        )}
      </section>
    </>
  );
}

function CampoFormula(p: { valor: string; erro?: string; disabled?: boolean; placeholder?: string; onChange: (v: string) => void }) {
  return (
    <div className={`campo-formula ${p.erro ? 'com-erro' : ''}`}>
      <input className="formula" value={p.valor} disabled={p.disabled} placeholder={p.placeholder} onChange={(e) => p.onChange(e.target.value)} spellCheck={false} maxLength={300} aria-invalid={!!p.erro} />
      {p.erro && <small className="erro-campo">{p.erro}</small>}
    </div>
  );
}
