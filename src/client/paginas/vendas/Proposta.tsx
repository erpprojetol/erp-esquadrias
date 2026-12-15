import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api';
import { dinheiro, formatarDocumento, numero } from '../../formato';
import { dataBR } from '../../componentes/Modal';
import type { Orc } from './Orcamento';
import { Totais } from './Orcamento';

/** Proposta comercial para o cliente: sem custos nem margens. Imprime em A4 ou salva em PDF. */
export function Proposta() {
  const { id } = useParams();
  const [orc, setOrc] = useState<Orc | null>(null);
  const [cfg, setCfg] = useState<Record<string, string>>({});

  useEffect(() => {
    api.get<Orc>(`/orcamentos/${id}`).then(setOrc);
    api.get<Record<string, string>>('/configuracoes').then(setCfg);
  }, [id]);

  if (!orc) return <div className="cartao vazio">Carregando…</div>;

  return (
    <>
      <div className="barra-impressao nao-imprimir">
        <Link to={`/orcamentos/${orc.id}`}>← Voltar ao orçamento</Link>
        <span className="suave">Para gerar o PDF, clique em Imprimir e escolha “Salvar como PDF”.</span>
        <button onClick={() => window.print()}>Imprimir / PDF</button>
      </div>

      <article className="proposta">
        <header className="proposta-topo">
          <img src="/marca/logo-projetol-escuro.svg" alt="Projetol" />
          <div>
            <h1>Proposta comercial</h1>
            <p>Nº {orc.numero}</p>
            <p>Emitida em {dataBR(orc.criado_em)} · válida até {dataBR(orc.validade)}</p>
          </div>
        </header>

        <section className="proposta-partes">
          <div>
            <h3>Cliente</h3>
            <p><strong>{orc.cliente_nome}</strong></p>
            {orc.cliente_documento && <p>{formatarDocumento(orc.cliente_documento)}</p>}
            {(orc.cliente_whatsapp || orc.cliente_telefone) && <p>{orc.cliente_whatsapp || orc.cliente_telefone}</p>}
            {orc.cliente_email && <p>{orc.cliente_email}</p>}
          </div>
          <div>
            <h3>Obra</h3>
            <p><strong>{orc.obra_nome || '—'}</strong></p>
            {orc.obra_endereco && <p>{orc.obra_endereco}</p>}
            {orc.cor_nome && <p>Acabamento: {orc.cor_nome}</p>}
          </div>
        </section>

        <table className="proposta-itens">
          <thead>
            <tr><th>#</th><th>Ambiente</th><th>Descrição</th><th className="direita">Medida (mm)</th><th className="direita">Qtd.</th><th className="direita">Valor un.</th><th className="direita">Total</th></tr>
          </thead>
          <tbody>
            {orc.itens.map((i, k) => (
              <tr key={i.id}>
                <td>{k + 1}</td>
                <td>{i.ambiente || '—'}</td>
                <td>{i.descricao}{i.cor_nome && i.cor_id !== orc.cor_id && <small className="linha2">Cor: {i.cor_nome}</small>}</td>
                <td className="direita">{i.largura_mm ? `${numero(i.largura_mm)} × ${numero(i.altura_mm)}` : '—'}</td>
                <td className="direita">{i.quantidade}</td>
                <td className="direita">{dinheiro(i.preco_unit_centavos)}</td>
                <td className="direita">{dinheiro(i.preco_unit_centavos * i.quantidade)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="proposta-totais">
          <Totais t={orc.totais} desconto={orc.desconto_percentual} />
        </div>

        <section className="proposta-condicoes">
          {orc.condicoes_pagamento && <p><strong>Pagamento:</strong> {orc.condicao_nome ?? orc.condicoes_pagamento}{orc.condicao_nome && orc.condicoes_pagamento !== orc.condicao_nome && ` (${orc.condicoes_pagamento})`}</p>}
          {orc.parcelas_sugeridas.length > 1 && (
            <ul className="parcelas-proposta">
              {orc.parcelas_sugeridas.map((pc, k) => (
                <li key={k}>
                  {pc.descricao}: <strong>{dinheiro(pc.valor_centavos)}</strong>{' '}
                  {pc.gatilho === 'aprovacao' ? 'na aprovação' : pc.gatilho === 'entrega' ? 'na entrega' : pc.gatilho === 'instalacao' ? 'após a instalação' : pc.vencimento ? `em ${Math.round((new Date(pc.vencimento + 'T12:00:00').getTime() - new Date(new Date().toLocaleDateString('en-CA') + 'T12:00:00').getTime()) / 86_400_000)} dias` : ''}
                </li>
              ))}
            </ul>
          )}
          {orc.prazo_entrega && <p><strong>Prazo de entrega:</strong> {orc.prazo_entrega}</p>}
          {orc.observacoes && <p className="pre"><strong>Observações:</strong> {orc.observacoes}</p>}
        </section>

        <footer className="proposta-rodape">
          <div className="assinatura">
            <span />
            <p>De acordo — {orc.cliente_nome}</p>
          </div>
          <p>{cfg.empresa_nome}{cfg.empresa_contato && ` · ${cfg.empresa_contato}`}</p>
        </footer>
      </article>
    </>
  );
}
