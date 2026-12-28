import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { api } from '../../api';
import { useEu } from '../../App';
import { dinheiro, formatarDocumento } from '../../formato';
import { dataBR } from '../../componentes/Modal';

type TipoPessoa = 'cliente' | 'fornecedor' | 'funcionario';
interface Lanc {
  id: number;
  tipo: 'pagar' | 'receber';
  descricao: string;
  documento: string | null;
  parcela: string | null;
  vencimento: string;
  valor_centavos: number;
  pago_centavos: number;
  saldo_centavos: number;
  ultima_baixa: string | null;
  categoria_nome: string | null;
  pedido_numero: string | null;
}

const ROTULO: Record<TipoPessoa, string> = { cliente: 'Cliente', fornecedor: 'Fornecedor', funcionario: 'Funcionário' };
const hoje = () => new Date().toLocaleDateString('en-CA');

/** Tudo que foi lançado para uma pessoa, em cores: liquidado, em aberto e vencido. Pronto para imprimir. */
export function RelatorioPessoa() {
  const eu = useEu();
  const [params, setParams] = useSearchParams();
  const tipoPessoa = (params.get('pessoa') as TipoPessoa) || 'cliente';
  const id = params.get('id') ?? '';
  const tipo = params.get('tipo') ?? 'todos';
  const situacao = params.get('situacao') ?? 'todos';
  const de = params.get('de') ?? '';
  const ate = params.get('ate') ?? '';
  const [pessoas, setPessoas] = useState<Record<TipoPessoa, { id: number; nome: string }[]> | null>(null);
  const [d, setD] = useState<{ pessoa: { nome: string; documento: string | null }; lancamentos: Lanc[] } | null>(null);

  const mudar = (mud: Record<string, string>) => {
    const n = new URLSearchParams({ pessoa: tipoPessoa, id, tipo, situacao, de, ate, ...mud });
    for (const [k, v] of [...n.entries()]) if (!v) n.delete(k);
    setParams(n, { replace: true });
  };

  useEffect(() => {
    api.get<NonNullable<typeof pessoas>>('/relatorios/pessoas').then(setPessoas);
  }, []);
  useEffect(() => {
    if (!id) return setD(null);
    const q = new URLSearchParams({ tipo_pessoa: tipoPessoa, id, tipo, situacao, ...(de ? { de } : {}), ...(ate ? { ate } : {}) });
    api.get<NonNullable<typeof d>>(`/relatorios/pessoa?${q}`).then(setD);
  }, [tipoPessoa, id, tipo, situacao, de, ate]);

  const h = hoje();
  const estado = (l: Lanc) => (l.saldo_centavos === 0 ? 'liquidado' : l.vencimento < h ? 'vencido' : 'aberto');
  const tot = useMemo(() => {
    const ls = d?.lancamentos ?? [];
    const soma = (f: (l: Lanc) => boolean, campo: 'valor_centavos' | 'saldo_centavos' | 'pago_centavos') => ls.filter(f).reduce((s, l) => s + l[campo], 0);
    return {
      receber: { total: soma((l) => l.tipo === 'receber', 'valor_centavos'), pago: soma((l) => l.tipo === 'receber', 'pago_centavos'), aberto: soma((l) => l.tipo === 'receber', 'saldo_centavos') },
      pagar: { total: soma((l) => l.tipo === 'pagar', 'valor_centavos'), pago: soma((l) => l.tipo === 'pagar', 'pago_centavos'), aberto: soma((l) => l.tipo === 'pagar', 'saldo_centavos') },
      vencido: soma((l) => estado(l) === 'vencido', 'saldo_centavos'),
      tem: { receber: ls.some((l) => l.tipo === 'receber'), pagar: ls.some((l) => l.tipo === 'pagar') },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d]);

  const lista = pessoas?.[tipoPessoa] ?? [];

  return (
    <>
      <div className="barra-impressao nao-imprimir">
        <Link to="/financeiro" className="botao secundario"><ArrowLeft size={15} /> Voltar</Link>
        <div className="filtros-relatorio">
          <div className="segmentado">
            {(['cliente', 'fornecedor', 'funcionario'] as TipoPessoa[]).map((t) => (
              <button key={t} className={tipoPessoa === t ? 'ativa' : ''} onClick={() => mudar({ pessoa: t, id: '' })}>{ROTULO[t]}</button>
            ))}
          </div>
          <label>{ROTULO[tipoPessoa]}
            <select value={id} onChange={(e) => mudar({ id: e.target.value })} style={{ minWidth: 220 }}>
              <option value="">Escolha…</option>
              {lista.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          </label>
          <label>Contas
            <select value={tipo} onChange={(e) => mudar({ tipo: e.target.value })}>
              <option value="todos">A pagar e a receber</option>
              <option value="receber">Só a receber</option>
              <option value="pagar">Só a pagar</option>
            </select>
          </label>
          <label>Situação
            <select value={situacao} onChange={(e) => mudar({ situacao: e.target.value })}>
              <option value="todos">Todas</option>
              <option value="abertos">Em aberto</option>
              <option value="liquidados">Liquidadas</option>
            </select>
          </label>
          <label>Vencimento de<input type="date" value={de} onChange={(e) => mudar({ de: e.target.value })} /></label>
          <label>até<input type="date" value={ate} onChange={(e) => mudar({ ate: e.target.value })} /></label>
        </div>
        <button onClick={() => window.print()} disabled={!d}><Printer size={16} /> Imprimir / salvar PDF</button>
      </div>

      {!id ? (
        <div className="cartao estado-vazio nao-imprimir"><strong>Escolha a pessoa</strong>O relatório mostra tudo que foi lançado para ela, separado por cores: liquidado, em aberto e vencido.</div>
      ) : !d ? (
        <div className="cartao vazio">Carregando…</div>
      ) : (
        <article className="proposta relatorio">
          <header className="proposta-topo">
            <img src="/marca/logo-projetol-escuro.svg" alt="Projetol" />
            <div>
              <h1>Relatório de lançamentos</h1>
              <p><strong>{ROTULO[tipoPessoa]}: {d.pessoa.nome}</strong>{d.pessoa.documento && ` · ${formatarDocumento(d.pessoa.documento)}`}</p>
              <p>
                {tipo === 'todos' ? 'A pagar e a receber' : tipo === 'receber' ? 'Contas a receber' : 'Contas a pagar'}
                {situacao !== 'todos' && ` · ${situacao === 'abertos' ? 'em aberto' : 'liquidadas'}`}
                {(de || ate) && ` · vencimento ${de ? `de ${dataBR(de)}` : ''} ${ate ? `até ${dataBR(ate)}` : ''}`}
              </p>
              <p>Emitido em {new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} por {eu.usuario.nome}</p>
            </div>
          </header>

          <section className="relatorio-resumo">
            {tot.tem.receber && (
              <>
                <div><span>A receber (total)</span><strong>{dinheiro(tot.receber.total)}</strong></div>
                <div className="cor-liquidado"><span>Recebido</span><strong>{dinheiro(tot.receber.pago)}</strong></div>
                <div className="cor-aberto"><span>Falta receber</span><strong>{dinheiro(tot.receber.aberto)}</strong></div>
              </>
            )}
            {tot.tem.pagar && (
              <>
                <div><span>A pagar (total)</span><strong>{dinheiro(tot.pagar.total)}</strong></div>
                <div className="cor-liquidado"><span>Pago</span><strong>{dinheiro(tot.pagar.pago)}</strong></div>
                <div className="cor-aberto"><span>Falta pagar</span><strong>{dinheiro(tot.pagar.aberto)}</strong></div>
              </>
            )}
            {tot.vencido > 0 && <div className="cor-vencido"><span>Vencido</span><strong>{dinheiro(tot.vencido)}</strong></div>}
          </section>

          <div className="legenda-cores">
            <span><i className="cor-liquidado" /> Liquidado</span>
            <span><i className="cor-aberto" /> Em aberto</span>
            <span><i className="cor-vencido" /> Vencido</span>
          </div>

          {!d.lancamentos.length ? (
            <p className="vazio">Nenhum lançamento com esses filtros.</p>
          ) : (
            <table className="proposta-itens relatorio-tabela tabela-cores">
              <thead>
                <tr>
                  <th>Vencimento</th>
                  <th>Descrição</th>
                  {tipo === 'todos' && <th>Tipo</th>}
                  <th className="direita">Valor</th>
                  <th className="direita">Pago</th>
                  <th className="direita">Em aberto</th>
                  <th>Situação</th>
                </tr>
              </thead>
              <tbody>
                {d.lancamentos.map((l) => {
                  const e = estado(l);
                  return (
                    <tr key={l.id} className={`linha-${e}`}>
                      <td className="nowrap">{dataBR(l.vencimento)}</td>
                      <td>
                        {l.descricao}
                        {(l.parcela || l.pedido_numero || l.documento || l.categoria_nome) && (
                          <small className="linha2">{[l.parcela && `Parc. ${l.parcela}`, l.pedido_numero && `Pedido ${l.pedido_numero}`, l.documento && `Doc. ${l.documento}`, l.categoria_nome].filter(Boolean).join(' · ')}</small>
                        )}
                      </td>
                      {tipo === 'todos' && <td>{l.tipo === 'receber' ? 'Receber' : 'Pagar'}</td>}
                      <td className="direita nowrap">{dinheiro(l.valor_centavos)}</td>
                      <td className="direita nowrap">{l.pago_centavos ? dinheiro(l.pago_centavos) : '—'}</td>
                      <td className="direita nowrap"><strong>{l.saldo_centavos ? dinheiro(l.saldo_centavos) : '—'}</strong></td>
                      <td className="nowrap">
                        <span className={`selo-cor ${e}`}>
                          {e === 'liquidado' ? `${l.tipo === 'receber' ? 'Recebido' : 'Pago'}${l.ultima_baixa ? ` ${dataBR(l.ultima_baixa)}` : ''}` : e === 'vencido' ? 'Vencido' : l.pago_centavos ? 'Parcial' : 'Em aberto'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <footer className="relatorio-rodape">Relatório gerado pelo Projetol ERP</footer>
        </article>
      )}
    </>
  );
}
