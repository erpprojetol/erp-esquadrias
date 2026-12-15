import { Fragment, useEffect, useState } from 'react';
import { api } from '../../api';
import { dinheiro, numero } from '../../formato';

interface Linha {
  chave: string;
  rotulo: string;
  total: boolean;
  valores: Record<string, number>;
  soma: number;
  detalhes: { id: number; codigo: string; nome: string; valores: Record<string, number>; total: number }[];
}
interface Dre {
  de: string;
  ate: string;
  regime: 'competencia' | 'caixa';
  meses: string[];
  linhas: Linha[];
  investimentos: { id: number; codigo: string; nome: string; valores: Record<string, number>; total: number }[];
  receita_total: number;
}

const nomeMes = (m: string) => {
  const [a, mm] = m.split('-').map(Number);
  return new Date(a, mm - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('.', '');
};

const valor = (v: number | undefined) => (v ? dinheiro(v) : '—');

export function DrePagina() {
  const ano = new Date().getFullYear();
  const mesAtual = new Date().toLocaleDateString('en-CA').slice(0, 7);
  const [de, setDe] = useState(`${ano}-01`);
  const [ate, setAte] = useState(mesAtual);
  const [regime, setRegime] = useState<'competencia' | 'caixa'>('competencia');
  const [centro, setCentro] = useState('');
  const [pedido, setPedido] = useState('');
  const [centros, setCentros] = useState<{ id: number; nome: string }[]>([]);
  const [pedidos, setPedidos] = useState<{ id: number; numero: string; cliente_nome: string; obra_nome: string | null }[]>([]);
  const [d, setD] = useState<Dre | null>(null);
  const [abertas, setAbertas] = useState<Set<string>>(new Set());

  useEffect(() => {
    api.get<any[]>('/financeiro/centros?situacao=todos').then(setCentros).catch(() => {});
    api.get<any[]>('/pedidos').then(setPedidos).catch(() => {});
  }, []);

  useEffect(() => {
    const q = new URLSearchParams({ de, ate, regime, ...(centro ? { centro_custo_id: centro } : {}), ...(pedido ? { pedido_id: pedido } : {}) });
    api.get<Dre>(`/dre?${q}`).then(setD);
  }, [de, ate, regime, centro, pedido]);

  const alternar = (k: string) => {
    const n = new Set(abertas);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    setAbertas(n);
  };
  const atalho = (meses: number) => {
    const fim = new Date();
    const ini = new Date(fim.getFullYear(), fim.getMonth() - meses + 1, 1);
    setDe(ini.toLocaleDateString('en-CA').slice(0, 7));
    setAte(mesAtual);
  };
  const pctReceita = (v: number) => (d?.receita_total ? `${numero(Math.round((v / d.receita_total) * 1000) / 10)}%` : '');

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>DRE gerencial</h1>
          <p className="sub">
            {regime === 'competencia'
              ? 'Regime de competência: receitas e despesas no mês em que aconteceram (venda aprovada, compra feita), mesmo que pagas depois.'
              : 'Regime de caixa: o que de fato entrou e saiu do caixa em cada mês, com juros e descontos.'}
          </p>
        </div>
        <button className="secundario nao-imprimir" onClick={() => window.print()}>Imprimir / PDF</button>
      </div>

      <div className="barra-ferramentas nao-imprimir">
        <div className="abas">
          <button className={regime === 'competencia' ? 'ativa' : ''} onClick={() => setRegime('competencia')}>Competência</button>
          <button className={regime === 'caixa' ? 'ativa' : ''} onClick={() => setRegime('caixa')}>Caixa</button>
        </div>
        <label className="filtro-data">De<input type="month" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label className="filtro-data">até<input type="month" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
        <div className="abas">
          <button onClick={() => atalho(3)}>3 meses</button>
          <button onClick={() => atalho(6)}>6 meses</button>
          <button onClick={() => { setDe(`${ano}-01`); setAte(mesAtual); }}>Ano</button>
        </div>
        <select value={centro} onChange={(e) => setCentro(e.target.value)} aria-label="Centro de custo">
          <option value="">Todos os centros de custo</option>
          {centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <select value={pedido} onChange={(e) => setPedido(e.target.value)} aria-label="Pedido">
          <option value="">Empresa toda</option>
          {pedidos.map((p) => <option key={p.id} value={p.id}>Pedido {p.numero} · {p.cliente_nome}</option>)}
        </select>
      </div>

      {!d ? (
        <div className="cartao vazio">Carregando…</div>
      ) : (
        <div className="tabela-rolavel cartao sem-padding">
          <table className="tabela dre">
            <thead>
              <tr>
                <th>Linha</th>
                {d.meses.length > 1 && d.meses.map((m) => <th key={m} className="direita">{nomeMes(m)}</th>)}
                <th className="direita">Total</th>
                <th className="direita">% receita</th>
              </tr>
            </thead>
            <tbody>
              {d.linhas.map((l) => (
                <Fragment key={l.chave}>
                  <tr
                    className={`${l.total ? 'total' : 'grupo'} ${l.chave === 'lucro_liquido' ? 'final' : ''} ${l.detalhes.length ? 'expansivel' : ''}`}
                    onClick={() => l.detalhes.length && alternar(l.chave)}
                  >
                    <td>
                      {l.detalhes.length > 0 && <span className="seta">{abertas.has(l.chave) ? '▾' : '▸'}</span>}
                      {l.rotulo}
                    </td>
                    {d.meses.length > 1 && d.meses.map((m) => <td key={m} className={`direita ${(l.valores[m] ?? 0) < 0 && l.total ? 'texto-erro' : ''}`}>{valor(l.valores[m])}</td>)}
                    <td className={`direita ${l.soma < 0 && l.total ? 'texto-erro' : ''}`}><strong>{valor(l.soma)}</strong></td>
                    <td className="direita suave">{l.soma ? pctReceita(l.soma) : ''}</td>
                  </tr>
                  {abertas.has(l.chave) &&
                    l.detalhes.map((c) => (
                      <tr key={c.id} className="categoria">
                        <td>{c.codigo} · {c.nome}</td>
                        {d.meses.length > 1 && d.meses.map((m) => <td key={m} className="direita">{valor(c.valores[m])}</td>)}
                        <td className="direita">{valor(c.total)}</td>
                        <td className="direita suave">{pctReceita(c.total)}</td>
                      </tr>
                    ))}
                </Fragment>
              ))}
              {d.investimentos.length > 0 && (
                <>
                  <tr className="separador"><td colSpan={d.meses.length + 3}>Fora do resultado</td></tr>
                  {d.investimentos.map((c) => (
                    <tr key={c.id} className="categoria">
                      <td>Investimento · {c.nome}</td>
                      {d.meses.length > 1 && d.meses.map((m) => <td key={m} className="direita">{valor(c.valores[m])}</td>)}
                      <td className="direita">{valor(c.total)}</td>
                      <td />
                    </tr>
                  ))}
                </>
              )}
            </tbody>
          </table>
        </div>
      )}
      <p className="suave pequeno nao-imprimir">
        Clique numa linha com ▸ para ver as categorias. Cada categoria do plano de contas cai na linha definida no campo "Grupo na DRE".
        Impostos sobre vendas entram como despesa lançada (categoria 2.01).
      </p>
    </>
  );
}
