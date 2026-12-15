import { useEu } from '../App';

const ETAPAS = [
  { n: 1, nome: 'Estrutura e segurança', desc: 'Login protegido, perfis de acesso e auditoria', feito: true },
  { n: 2, nome: 'Cadastros', desc: 'Clientes, fornecedores, materiais e tipologias', feito: true },
  { n: 3, nome: 'Orçamentos e pedidos', desc: 'Proposta, aprovação, parcelas e andamento', feito: true },
  { n: 4, nome: 'Financeiro', desc: 'Pagar e receber, fluxo de caixa, conciliação', feito: true },
  { n: 5, nome: 'Custo por pedido', desc: 'Orçado × realizado e margem real', feito: true },
  { n: 6, nome: 'DRE', desc: 'Resultado gerencial e por pedido', feito: true },
];

function saudacao() {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

export function Inicio() {
  const eu = useEu();
  const feitas = ETAPAS.filter((e) => e.feito).length;
  const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <>
      <section className="faixa-boas-vindas">
        <div>
          <p className="sobretitulo">{hoje.charAt(0).toUpperCase() + hoje.slice(1)}</p>
          <h1>
            {saudacao()}, {eu.usuario.nome}
          </h1>
          <p>
            Conectado como {eu.usuario.email} · {eu.perfilRotulo}
          </p>
        </div>
        <img src="/marca/icone-projetol-branco.svg" alt="" aria-hidden="true" className="faixa-icone" />
      </section>

      <div className="cabecalho-secao">
        <h2>Construção do ERP</h2>
        <span className="progresso-texto">
          {feitas} de {ETAPAS.length} etapas
        </span>
      </div>
      <div className="barra-progresso" aria-hidden="true">
        <div style={{ width: `${(feitas / ETAPAS.length) * 100}%` }} />
      </div>

      <div className="grade-etapas">
        {ETAPAS.map((e) => (
          <div key={e.n} className={`cartao etapa ${e.feito ? 'feito' : ''}`}>
            <span className="num">{e.feito ? '✓' : e.n}</span>
            <div>
              <strong>{e.nome}</strong>
              <p>{e.desc}</p>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
