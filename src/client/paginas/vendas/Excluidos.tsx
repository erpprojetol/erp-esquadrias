import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArchiveRestore, Inbox } from 'lucide-react';
import { api, ErroApi } from '../../api';
import { useEu } from '../../App';
import { dinheiro } from '../../formato';
import { Modal } from '../../componentes/Modal';
import { avisar } from '../../componentes/Toast';

interface Excluido {
  auditoria_id: number;
  tipo: 'pedido' | 'orcamento';
  numero: string;
  pedido_numero: string | null;
  cliente_nome: string;
  obra_nome: string | null;
  valor_centavos: number | null;
  contas_receber: number;
  recebimentos: number;
  excluido_em: string;
  excluido_por: string;
  restaurado: boolean;
}

const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** Pedidos e orçamentos excluídos, com opção de restaurar. */
export function Excluidos() {
  const eu = useEu();
  const navegar = useNavigate();
  const podeEscrever = eu.permissoes.pedidos === 'escrita';
  const [lista, setLista] = useState<Excluido[] | null>(null);
  const [confirmar, setConfirmar] = useState<Excluido | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = () => api.get<Excluido[]>('/lixeira').then(setLista);
  useEffect(() => {
    carregar();
  }, []);

  async function restaurar(e: Excluido) {
    setErro(null);
    try {
      const r = await api.post<{ pedido_id: number | null; orcamento_id: number | null; avisos: string[] }>(`/lixeira/${e.auditoria_id}/restaurar`, {});
      avisar(r.avisos.length ? r.avisos.join(' ') : `${e.tipo === 'pedido' ? 'Pedido' : 'Orçamento'} ${e.numero} restaurado.`);
      setConfirmar(null);
      navegar(r.pedido_id ? `/pedidos/${r.pedido_id}` : `/orcamentos/${r.orcamento_id}`);
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : 'Não foi possível restaurar.');
    }
  }

  return (
    <>
      <p className="trilha"><Link to="/pedidos">Produção</Link> / Excluídos</p>
      <div className="cabecalho-pagina">
        <div>
          <h1>Pedidos e orçamentos excluídos</h1>
          <p className="sub">Excluiu sem querer? Restaure aqui: volta tudo como estava, com o mesmo número, as parcelas, as contas a receber e os recebimentos.</p>
        </div>
      </div>

      {!lista ? (
        <div className="cartao vazio">Carregando…</div>
      ) : !lista.length ? (
        <div className="cartao estado-vazio"><Inbox size={32} /><strong>Nada excluído</strong>Pedidos e orçamentos excluídos aparecem aqui.</div>
      ) : (
        <table className="tabela">
          <thead>
            <tr><th>Excluído em</th><th>O quê</th><th>Cliente</th><th className="direita">Valor</th><th>Ia junto</th><th /></tr>
          </thead>
          <tbody>
            {lista.map((e) => (
              <tr key={e.auditoria_id} className={e.restaurado ? 'inativo' : ''}>
                <td>{dataHora(e.excluido_em)}<small className="linha2">{e.excluido_por}</small></td>
                <td>
                  <strong>{e.tipo === 'pedido' ? 'Pedido' : 'Orçamento'} {e.numero}</strong>
                  {e.tipo === 'orcamento' && e.pedido_numero && <small className="linha2">com o pedido {e.pedido_numero}</small>}
                </td>
                <td>{e.cliente_nome}{e.obra_nome && <small className="linha2">{e.obra_nome}</small>}</td>
                <td className="direita">{e.valor_centavos != null ? dinheiro(e.valor_centavos) : '—'}</td>
                <td className="suave">{e.contas_receber ? `${e.contas_receber} contas a receber${e.recebimentos ? `, ${e.recebimentos} recebimentos` : ''}` : '—'}</td>
                <td className="direita">
                  {e.restaurado ? (
                    <span className="situacao etapa-concluido">Restaurado</span>
                  ) : (
                    podeEscrever && <button className="secundario pequeno-botao" onClick={() => setConfirmar(e)}><ArchiveRestore size={14} /> Restaurar</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {confirmar && (
        <Modal
          titulo={`Restaurar ${confirmar.tipo === 'pedido' ? 'pedido' : 'orçamento'} ${confirmar.numero}?`}
          aoFechar={() => setConfirmar(null)}
          rodape={<><span className="espaco" /><button className="secundario" onClick={() => setConfirmar(null)}>Voltar</button><button onClick={() => restaurar(confirmar)}><ArchiveRestore size={15} /> Restaurar</button></>}
        >
          {erro && <div className="aviso erro">{erro}</div>}
          <p>Volta como estava no momento da exclusão:</p>
          <ul className="lista-exclusao">
            {confirmar.tipo === 'orcamento' && <li>O orçamento e os itens</li>}
            {(confirmar.tipo === 'pedido' || confirmar.pedido_numero) && <li>O pedido, a etapa, as parcelas e os custos da produção</li>}
            {confirmar.contas_receber > 0 && <li>{confirmar.contas_receber} contas a receber{confirmar.recebimentos ? ` e ${confirmar.recebimentos} recebimentos (o saldo do banco volta a contar esses valores)` : ''}</li>}
          </ul>
          <p className="suave pequeno">
            Contas a pagar que estavam ligadas ao pedido continuaram no financeiro, mas sem o vínculo; se quiser, ligue de novo abrindo cada uma. O histórico de etapas anterior não é recuperado (fica registrada a restauração).
          </p>
        </Modal>
      )}
    </>
  );
}
