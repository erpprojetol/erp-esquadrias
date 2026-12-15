import { useEu } from '../App';

const ETAPAS = [
  { n: 1, nome: 'Estrutura, login seguro, perfis e auditoria', feito: true },
  { n: 2, nome: 'Cadastros: clientes, fornecedores, materiais e tipologias' },
  { n: 3, nome: 'Orçamentos e pedidos, com parcelas' },
  { n: 4, nome: 'Contas a pagar e receber, plano de contas e centros de custo' },
  { n: 5, nome: 'Custo por pedido (orçado × realizado)' },
  { n: 6, nome: 'DRE gerencial e por pedido' },
];

export function Inicio() {
  const eu = useEu();
  return (
    <>
      <h1>Olá, {eu.usuario.nome}</h1>
      <p className="sub">Você está conectado como {eu.usuario.email} ({eu.perfilRotulo}).</p>
      <div className="cartao">
        <h2>Andamento do ERP</h2>
        <ol className="etapas">
          {ETAPAS.map((e) => (
            <li key={e.n} className={e.feito ? 'feito' : ''}>
              <span className="num">{e.feito ? '✓' : e.n}</span>
              {e.nome}
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}
