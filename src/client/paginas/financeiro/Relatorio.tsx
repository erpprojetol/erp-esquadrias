import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { api } from '../../api';
import { useEu } from '../../App';
import { dinheiro } from '../../formato';
import { dataBR } from '../../componentes/Modal';
import type { Lancamento } from './Lancamentos';

type Tipo = 'pagar' | 'receber';

const SITUACOES: Record<string, string> = { abertos: 'Em aberto', vencidos: 'Vencidos', pagos: 'Pagos / recebidos', todos: 'Todos (exceto cancelados)' };
const ROTULO_SIT: Record<string, string> = { aberto: 'Em aberto', parcial: 'Parcial', pago: 'Pago', cancelado: 'Cancelado' };

const hoje = () => new Date().toLocaleDateString('en-CA');
const primeiroDia = () => hoje().slice(0, 8) + '01';
const ultimoDia = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).toLocaleDateString('en-CA');
};

/** Relatório de contas a pagar ou a receber por período, pronto para imprimir ou salvar em PDF. */
export function RelatorioContas() {
  const eu = useEu();
  const [params, setParams] = useSearchParams();
  const tipo = (params.get('tipo') === 'receber' ? 'receber' : 'pagar') as Tipo;
  const situacao = params.get('situacao') && SITUACOES[params.get('situacao')!] ? params.get('situacao')! : 'abertos';
  const de = params.get('de') ?? primeiroDia();
  const ate = params.get('ate') ?? ultimoDia();
  const agrupar = params.get('agrupar') ?? 'nenhum';
  const [dados, setDados] = useState<{ lancamentos: Lancamento[]; hoje: string } | null>(null);
  const [empresa, setEmpresa] = useState<Record<string, string>>({});

  const mudar = (k: string, v: string) => {
    const n = new URLSearchParams({ tipo, situacao, de, ate, agrupar });
    n.set(k, v);
    setParams(n, { replace: true });
  };

  useEffect(() => {
    api.get<Record<string, string>>('/configuracoes').then(setEmpresa).catch(() => {});
  }, []);
  useEffect(() => {
    setDados(null);
    const q = new URLSearchParams({ tipo, situacao, ...(de ? { de } : {}), ...(ate ? { ate } : {}) });
    api.get<{ lancamentos: Lancamento[]; hoje: string }>(`/financeiro/lancamentos?${q}`).then((r) =>
      setDados({ ...r, lancamentos: situacao === 'todos' ? r.lancamentos.filter((l) => l.situacao !== 'cancelado') : r.lancamentos }),
    );
  }, [tipo, situacao, de, ate]);

  const receber = tipo === 'receber';
  const pagos = situacao === 'pagos';
  const pessoa = (l: Lancamento) => (receber ? l.cliente_nome : l.fornecedor_nome);

  const grupos = useMemo(() => {
    const ls = dados?.lancamentos ?? [];
    if (agrupar === 'nenhum') return [{ nome: '', itens: ls }];
    const chave = (l: Lancamento) =>
      agrupar === 'categoria' ? l.categoria_nome || 'Sem categoria' : agrupar === 'pessoa' ? pessoa(l) || 'Sem ' + (receber ? 'cliente' : 'fornecedor') : (l.vencimento ? dataBR(l.vencimento) : 'Sem vencimento');
    const m = new Map<string, Lancamento[]>();
    for (const l of ls) m.set(chave(l), [...(m.get(chave(l)) ?? []), l]);
    const arr = [...m.entries()].map(([nome, itens]) => ({ nome, itens }));
    if (agrupar !== 'vencimento') arr.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    return arr;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados, agrupar]);

  const soma = (ls: Lancamento[]) => ({
    valor: ls.reduce((s, l) => s + l.valor_centavos, 0),
    pago: ls.reduce((s, l) => s + l.pago_centavos, 0),
    saldo: ls.reduce((s, l) => s + (l.situacao === 'cancelado' ? 0 : l.saldo_centavos), 0),
  });
  const total = soma(dados?.lancamentos ?? []);
  const vencidos = (dados?.lancamentos ?? []).filter((l) => l.saldo_centavos > 0 && l.vencimento && l.vencimento < (dados?.hoje ?? hoje()));
  const titulo = `Relatório de contas a ${receber ? 'receber' : 'pagar'}`;

  return (
    <>
      <div className="barra-impressao nao-imprimir">
        <Link to={`/financeiro/${tipo}`} className="botao secundario"><ArrowLeft size={15} /> Voltar</Link>
        <div className="filtros-relatorio">
          <div className="segmentado">
            <button className={!receber ? 'ativa' : ''} onClick={() => mudar('tipo', 'pagar')}>A pagar</button>
            <button className={receber ? 'ativa' : ''} onClick={() => mudar('tipo', 'receber')}>A receber</button>
          </div>
          <label>Situação
            <select value={situacao} onChange={(e) => mudar('situacao', e.target.value)}>
              {Object.entries(SITUACOES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label>{pagos ? 'Pago de' : 'Vencimento de'}<input type="date" value={de} onChange={(e) => mudar('de', e.target.value)} /></label>
          <label>até<input type="date" value={ate} onChange={(e) => mudar('ate', e.target.value)} /></label>
          <label>Agrupar por
            <select value={agrupar} onChange={(e) => mudar('agrupar', e.target.value)}>
              <option value="nenhum">Não agrupar</option>
              <option value="vencimento">{pagos ? 'Data' : 'Vencimento'}</option>
              <option value="pessoa">{receber ? 'Cliente' : 'Fornecedor'}</option>
              <option value="categoria">Categoria</option>
            </select>
          </label>
        </div>
        <button onClick={() => window.print()} disabled={!dados}><Printer size={16} /> Imprimir / salvar PDF</button>
      </div>
      <p className="nao-imprimir suave pequeno" style={{ marginTop: '-0.4rem' }}>Para gerar o PDF, clique em Imprimir e escolha “Salvar como PDF” como impressora.</p>

      <article className="proposta relatorio">
        <header className="proposta-topo">
          <img src="/marca/logo-projetol-escuro.svg" alt="Projetol" />
          <div>
            <h1>{titulo}</h1>
            <p>{SITUACOES[situacao]} · {pagos ? 'pagamento' : 'vencimento'} de {de ? dataBR(de) : 'início'} a {ate ? dataBR(ate) : 'hoje'}</p>
            <p>Emitido em {new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} por {eu.usuario.nome}</p>
          </div>
        </header>

        <section className="relatorio-resumo">
          <div><span>Lançamentos</span><strong>{dados?.lancamentos.length ?? '—'}</strong></div>
          <div><span>Valor total</span><strong>{dinheiro(total.valor)}</strong></div>
          <div><span>{receber ? 'Recebido' : 'Pago'}</span><strong>{dinheiro(total.pago)}</strong></div>
          <div className="destaque"><span>{receber ? 'A receber' : 'A pagar'}</span><strong>{dinheiro(total.saldo)}</strong></div>
          {vencidos.length > 0 && <div className="alerta"><span>Vencido ({vencidos.length})</span><strong>{dinheiro(soma(vencidos).saldo)}</strong></div>}
        </section>

        {!dados ? (
          <p className="vazio">Carregando…</p>
        ) : dados.lancamentos.length === 0 ? (
          <p className="vazio">Nenhum lançamento neste período.</p>
        ) : (
          <table className="proposta-itens relatorio-tabela">
            <thead>
              <tr>
                <th>{pagos ? 'Pago em' : 'Vencimento'}</th>
                <th>Descrição</th>
                <th>{receber ? 'Cliente' : 'Fornecedor'}</th>
                <th>Categoria</th>
                <th className="direita">Valor</th>
                <th className="direita">{receber ? 'Recebido' : 'Pago'}</th>
                <th className="direita">Saldo</th>
                <th>Situação</th>
              </tr>
            </thead>
            {grupos.map((g) => {
              const s = soma(g.itens);
              return (
                <tbody key={g.nome || 'todos'}>
                  {g.nome && <tr className="grupo"><td colSpan={8}>{g.nome}</td></tr>}
                  {g.itens.map((l) => {
                    const atrasado = l.saldo_centavos > 0 && l.vencimento && l.vencimento < dados.hoje;
                    return (
                      <tr key={l.id}>
                        <td className="nowrap">{pagos ? (l.ultima_baixa ? dataBR(l.ultima_baixa) : '—') : l.vencimento ? dataBR(l.vencimento) : '—'}</td>
                        <td>{l.descricao}{(l.parcela || l.pedido_numero || l.documento) && <small className="linha2">{[l.parcela && `Parc. ${l.parcela}`, l.pedido_numero && `Pedido ${l.pedido_numero}`, l.documento && `Doc. ${l.documento}`].filter(Boolean).join(' · ')}</small>}</td>
                        <td>{pessoa(l) || '—'}</td>
                        <td>{l.categoria_nome || '—'}</td>
                        <td className="direita nowrap">{dinheiro(l.valor_centavos)}</td>
                        <td className="direita nowrap">{l.pago_centavos ? dinheiro(l.pago_centavos) : '—'}</td>
                        <td className="direita nowrap"><strong>{dinheiro(l.situacao === 'cancelado' ? 0 : l.saldo_centavos)}</strong></td>
                        <td className={atrasado ? 'texto-erro' : ''}>{atrasado ? 'Vencido' : ROTULO_SIT[l.situacao]}</td>
                      </tr>
                    );
                  })}
                  {g.nome && (
                    <tr className="subtotal">
                      <td colSpan={4}>Subtotal · {g.itens.length} {g.itens.length === 1 ? 'lançamento' : 'lançamentos'}</td>
                      <td className="direita nowrap">{dinheiro(s.valor)}</td>
                      <td className="direita nowrap">{dinheiro(s.pago)}</td>
                      <td className="direita nowrap">{dinheiro(s.saldo)}</td>
                      <td />
                    </tr>
                  )}
                </tbody>
              );
            })}
            <tfoot>
              <tr>
                <td colSpan={4}>Total geral</td>
                <td className="direita nowrap">{dinheiro(total.valor)}</td>
                <td className="direita nowrap">{dinheiro(total.pago)}</td>
                <td className="direita nowrap">{dinheiro(total.saldo)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        )}
        <footer className="relatorio-rodape">
          {[empresa.empresa_razao_social || empresa.empresa_nome || 'Projetol', empresa.empresa_cnpj && `CNPJ ${empresa.empresa_cnpj}`, empresa.empresa_telefone || empresa.empresa_contato].filter(Boolean).join(' · ')} · Relatório gerado pelo Projetol ERP
        </footer>
      </article>
    </>
  );
}
