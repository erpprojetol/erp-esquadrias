import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgePercent, ChevronDown, ChevronRight, Inbox, Send } from 'lucide-react';
import { api, ErroApi } from '../../api';
import { useEu } from '../../App';
import { dinheiro, numero } from '../../formato';
import { dataBR, Modal } from '../../componentes/Modal';
import { avisar } from '../../componentes/Toast';

interface Item {
  baixa_id: number;
  data: string;
  recebido_centavos: number;
  descricao: string;
  pedido_id: number;
  pedido_numero: string;
  cliente_nome: string;
  percentual: number;
  comissao_centavos: number;
  comissao_lancamento_id: number | null;
}
interface Vendedor {
  vendedor_id: number;
  nome: string;
  recebido_centavos: number;
  comissao_centavos: number;
  lancada_centavos: number;
  a_lancar_centavos: number;
  itens: Item[];
}

const hoje = () => new Date().toLocaleDateString('en-CA');
const mesAnterior = () => {
  const d = new Date();
  const ini = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  const fim = new Date(d.getFullYear(), d.getMonth(), 0);
  return { de: ini.toLocaleDateString('en-CA'), ate: fim.toLocaleDateString('en-CA') };
};
const dia10Seguinte = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + 1, 10).toLocaleDateString('en-CA');
};

/** Comissões sobre o que foi recebido no período, por vendedor. */
export function Comissoes() {
  const eu = useEu();
  const podeEscrever = eu.permissoes.financeiro === 'escrita';
  const [periodo, setPeriodo] = useState(() => ({ de: hoje().slice(0, 8) + '01', ate: hoje() }));
  const [dados, setDados] = useState<{ vendedores: Vendedor[]; totais: { recebido_centavos: number; comissao_centavos: number; a_lancar_centavos: number } } | null>(null);
  const [aberto, setAberto] = useState<number | null>(null);
  const [lancar, setLancar] = useState<Vendedor | null>(null);

  const carregar = () => api.get<typeof dados>(`/comissoes?de=${periodo.de}&ate=${periodo.ate}`).then(setDados);
  useEffect(() => {
    setDados(null);
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodo]);

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>Comissões</h1>
          <p className="sub">Calculadas sobre o que foi recebido dos pedidos de cada vendedor. O % fica congelado na aprovação do orçamento.</p>
        </div>
      </div>

      <div className="barra-ferramentas">
        <label className="filtro-data">De <input type="date" value={periodo.de} onChange={(e) => setPeriodo({ ...periodo, de: e.target.value })} /></label>
        <label className="filtro-data">até <input type="date" value={periodo.ate} onChange={(e) => setPeriodo({ ...periodo, ate: e.target.value })} /></label>
        <div className="abas">
          <button onClick={() => setPeriodo({ de: hoje().slice(0, 8) + '01', ate: hoje() })}>Este mês</button>
          <button onClick={() => setPeriodo(mesAnterior())}>Mês passado</button>
        </div>
      </div>

      {dados && (
        <div className="grade-kpi" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          <div className="cartao kpi"><span>Recebido no período</span><strong>{dinheiro(dados.totais.recebido_centavos)}</strong></div>
          <div className="cartao kpi"><span>Comissão do período</span><strong>{dinheiro(dados.totais.comissao_centavos)}</strong></div>
          <div className="cartao kpi destaque"><span>Ainda não lançada</span><strong>{dinheiro(dados.totais.a_lancar_centavos)}</strong></div>
        </div>
      )}

      {!dados ? (
        <div className="cartao vazio">Carregando…</div>
      ) : !dados.vendedores.length ? (
        <div className="cartao estado-vazio">
          <Inbox size={32} />
          <strong>Nenhum recebimento com vendedor neste período</strong>
          Escolha o vendedor em cada orçamento (em “Dados do orçamento”) e defina o % de comissão em Configurações → Usuários.
        </div>
      ) : (
        dados.vendedores.map((v) => (
          <section className="cartao" key={v.vendedor_id}>
            <div className="cartao-titulo">
              <button className="link-titulo" onClick={() => setAberto(aberto === v.vendedor_id ? null : v.vendedor_id)}>
                {aberto === v.vendedor_id ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                <h2>{v.nome}</h2>
              </button>
              <div className="acoes">
                <span className="suave pequeno">Recebido {dinheiro(v.recebido_centavos)} · comissão <b>{dinheiro(v.comissao_centavos)}</b>{v.lancada_centavos > 0 && ` · já lançada ${dinheiro(v.lancada_centavos)}`}</span>
                {podeEscrever && v.a_lancar_centavos > 0 && (
                  <button onClick={() => setLancar(v)}><Send size={15} /> Lançar {dinheiro(v.a_lancar_centavos)} no contas a pagar</button>
                )}
                {v.a_lancar_centavos === 0 && v.comissao_centavos > 0 && <span className="situacao etapa-concluido">Tudo lançado</span>}
              </div>
            </div>
            {aberto === v.vendedor_id && (
              <table className="tabela compacta">
                <thead>
                  <tr><th>Recebido em</th><th>Pedido</th><th>Parcela</th><th className="direita">Recebido</th><th className="direita">%</th><th className="direita">Comissão</th><th>Situação</th></tr>
                </thead>
                <tbody>
                  {v.itens.map((i) => (
                    <tr key={i.baixa_id}>
                      <td>{dataBR(i.data)}</td>
                      <td><Link to={`/pedidos/${i.pedido_id}`}>{i.pedido_numero}</Link><small className="linha2">{i.cliente_nome}</small></td>
                      <td>{i.descricao}</td>
                      <td className="direita">{dinheiro(i.recebido_centavos)}</td>
                      <td className="direita">{numero(i.percentual)}%</td>
                      <td className="direita"><strong>{dinheiro(i.comissao_centavos)}</strong></td>
                      <td>{i.comissao_lancamento_id ? <Link to={`/financeiro/lancamento/${i.comissao_lancamento_id}`}>Lançada</Link> : <span className="suave">A lançar</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        ))
      )}
      {lancar && <LancarModal v={lancar} periodo={periodo} aoFechar={() => setLancar(null)} aoLancar={() => { setLancar(null); carregar(); }} />}
    </>
  );
}

function LancarModal({ v, periodo, aoFechar, aoLancar }: { v: Vendedor; periodo: { de: string; ate: string }; aoFechar: () => void; aoLancar: () => void }) {
  const [vencimento, setVencimento] = useState(dia10Seguinte());
  const [erro, setErro] = useState<string | null>(null);
  const pedidos = new Set(v.itens.filter((i) => !i.comissao_lancamento_id).map((i) => i.pedido_id)).size;
  async function confirmar() {
    try {
      const r = await api.post<{ total_centavos: number; lancamentos: number }>('/comissoes/lancar', { vendedor_id: v.vendedor_id, ...periodo, vencimento });
      avisar(`Comissão de ${dinheiro(r.total_centavos)} lançada no contas a pagar.`);
      aoLancar();
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Erro ao lançar.');
    }
  }
  return (
    <Modal
      titulo={`Lançar comissão de ${v.nome}`}
      aoFechar={aoFechar}
      rodape={<><span className="espaco" /><button className="secundario" onClick={aoFechar}>Voltar</button><button onClick={confirmar}><BadgePercent size={15} /> Lançar {dinheiro(v.a_lancar_centavos)}</button></>}
    >
      {erro && <div className="aviso erro">{erro}</div>}
      <p>Será criada <strong>{pedidos} {pedidos === 1 ? 'conta' : 'contas'} a pagar</strong> (uma por pedido, na categoria Comissões), somando <strong>{dinheiro(v.a_lancar_centavos)}</strong>. Elas entram no custo de cada pedido.</p>
      <label className="campo" style={{ maxWidth: 220 }}><span>Vencimento</span><input type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} /></label>
      <p className="suave pequeno">Cada recebimento só gera comissão uma vez. Se você cancelar a conta a pagar, a comissão volta para “a lançar”.</p>
    </Modal>
  );
}
