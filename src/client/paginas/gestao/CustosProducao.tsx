import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useEu } from '../../App';
import { FormApontamento, ListaApontamentos, type Apontamento } from '../../componentes/CustosProducao';
import { ROTULO_ETAPA } from '../../componentes/Modal';

interface PedidoResumo {
  id: number;
  numero: string;
  cliente_nome: string;
  obra_nome: string | null;
  status: string;
}

const inicioMes = () => new Date().toLocaleDateString('en-CA').slice(0, 8) + '01';

/** Lançamento rápido de custos de produção, para qualquer pedido em andamento. */
export function PaginaCustosProducao() {
  const eu = useEu();
  const [pedidos, setPedidos] = useState<PedidoResumo[]>([]);
  const [itens, setItens] = useState<Apontamento[] | null>(null);
  const [filtro, setFiltro] = useState({ pedido: '', de: inicioMes(), ate: '' });

  useEffect(() => {
    api.get<{ pedidos: PedidoResumo[] }>('/custos/pedidos?situacao=abertos').then((r) => setPedidos(r.pedidos));
  }, []);

  const carregar = () => {
    const q = new URLSearchParams();
    if (filtro.pedido) q.set('pedido_id', filtro.pedido);
    if (filtro.de) q.set('de', filtro.de);
    if (filtro.ate) q.set('ate', filtro.ate);
    api.get<{ apontamentos: Apontamento[] }>(`/custos/apontamentos?${q}`).then((r) => setItens(r.apontamentos));
  };
  useEffect(carregar, [filtro]); // eslint-disable-line react-hooks/exhaustive-deps

  const podeEditar = eu.permissoes.custos === 'escrita';
  const opcoes = pedidos.map((p) => ({ id: p.id, rotulo: `${p.numero} · ${p.cliente_nome}${p.obra_nome ? ` · ${p.obra_nome}` : ''} (${ROTULO_ETAPA[p.status]})` }));

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1>Custos da produção</h1>
          <p className="sub">Lance o que cada pedido consumiu: metros de perfil, vidro, tinta, parafusos, mão de obra… Tudo entra no custo real da obra.</p>
        </div>
      </div>

      {podeEditar && (
        <section className="cartao">
          <h2>Novo lançamento</h2>
          <FormApontamento pedidos={opcoes} aoLancar={carregar} />
        </section>
      )}

      <section className="cartao">
        <div className="cartao-titulo">
          <h2>Lançamentos</h2>
          <div className="acoes filtros-linha">
            <select value={filtro.pedido} onChange={(e) => setFiltro({ ...filtro, pedido: e.target.value })} aria-label="Pedido">
              <option value="">Todos os pedidos</option>
              {opcoes.map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}
            </select>
            <input type="date" value={filtro.de} onChange={(e) => setFiltro({ ...filtro, de: e.target.value })} aria-label="De" />
            <input type="date" value={filtro.ate} onChange={(e) => setFiltro({ ...filtro, ate: e.target.value })} aria-label="Até" />
          </div>
        </div>
        {itens && <ListaApontamentos itens={itens} podeRemover={podeEditar} mostrarPedido aoMudar={carregar} />}
      </section>
    </>
  );
}
