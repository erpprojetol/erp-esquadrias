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

      <DocumentoProposta p={orc} empresa={empresaDasConfiguracoes(cfg)} />
    </>
  );
}

/** Dados que a proposta precisa (o orçamento interno e a versão pública do link têm esse formato). */
export interface DadosProposta {
  numero: string;
  criado_em: string;
  validade: string | null;
  cliente_nome: string;
  cliente_documento?: string | null;
  cliente_whatsapp?: string | null;
  cliente_telefone?: string | null;
  cliente_email?: string | null;
  obra_nome: string | null;
  obra_endereco: string | null;
  cor_id: number | null;
  cor_nome: string | null;
  itens: { id: number; ambiente: string | null; descricao: string; cor_id: number | null; cor_nome: string | null; largura_mm: number | null; altura_mm: number | null; quantidade: number; preco_unit_centavos: number }[];
  totais: Orc['totais'];
  desconto_percentual: number;
  condicao_nome: string | null;
  condicoes_pagamento: string | null;
  parcelas_sugeridas: Orc['parcelas_sugeridas'];
  vencimentos_personalizados?: boolean;
  prazo_entrega: string | null;
  observacoes: string | null;
}

/** O "papel" da proposta, usado na impressão e na página que o cliente abre pelo link. */
export interface DadosEmpresa {
  nome?: string | null;
  razao_social?: string | null;
  cnpj?: string | null;
  ie?: string | null;
  endereco?: string | null;
  telefone?: string | null;
  email?: string | null;
  contato?: string | null;
}

export const empresaDasConfiguracoes = (cfg: Record<string, string>): DadosEmpresa => ({
  nome: cfg.empresa_nome, razao_social: cfg.empresa_razao_social, cnpj: cfg.empresa_cnpj, ie: cfg.empresa_ie,
  endereco: cfg.empresa_endereco, telefone: cfg.empresa_telefone, email: cfg.empresa_email, contato: cfg.empresa_contato,
});

/** Bloco com razão social, CNPJ, IE e contatos da empresa, abaixo do logo. */
function BlocoEmpresa({ e }: { e: DadosEmpresa }) {
  const docs = [e.cnpj && `CNPJ ${e.cnpj}`, e.ie && `IE ${e.ie}`].filter(Boolean).join(' · ');
  const contatos = [e.telefone, e.email, e.contato].filter(Boolean).join(' · ');
  if (!e.razao_social && !docs && !e.endereco && !contatos) return null;
  return (
    <div className="proposta-empresa">
      {e.razao_social && <strong>{e.razao_social}</strong>}
      {docs && <span>{docs}</span>}
      {e.endereco && <span>{e.endereco}</span>}
      {contatos && <span>{contatos}</span>}
    </div>
  );
}

export function DocumentoProposta({ p, empresa, semAssinatura }: { p: DadosProposta; empresa: DadosEmpresa; semAssinatura?: boolean }) {
  return (
      <article className="proposta">
        <header className="proposta-topo">
          <div className="proposta-marca">
            <img src="/marca/logo-projetol-escuro.svg" alt={empresa.nome ?? 'Projetol'} />
            <BlocoEmpresa e={empresa} />
          </div>
          <div>
            <h1>Proposta comercial</h1>
            <p>Nº {p.numero}</p>
            <p>Emitida em {dataBR(p.criado_em)} · válida até {dataBR(p.validade)}</p>
          </div>
        </header>

        <section className="proposta-partes">
          <div>
            <h3>Cliente</h3>
            <p><strong>{p.cliente_nome}</strong></p>
            {p.cliente_documento && <p>{formatarDocumento(p.cliente_documento)}</p>}
            {(p.cliente_whatsapp || p.cliente_telefone) && <p>{p.cliente_whatsapp || p.cliente_telefone}</p>}
            {p.cliente_email && <p>{p.cliente_email}</p>}
          </div>
          <div>
            <h3>Obra</h3>
            <p><strong>{p.obra_nome || '—'}</strong></p>
            {p.obra_endereco && <p>{p.obra_endereco}</p>}
            {p.cor_nome && <p>Acabamento: {p.cor_nome}</p>}
          </div>
        </section>

        <table className="proposta-itens">
          <thead>
            <tr><th>#</th><th>Ambiente</th><th>Descrição</th><th className="direita">Medida (mm)</th><th className="direita">Qtd.</th><th className="direita">Valor un.</th><th className="direita">Total</th></tr>
          </thead>
          <tbody>
            {p.itens.map((i, k) => (
              <tr key={i.id}>
                <td>{k + 1}</td>
                <td>{i.ambiente || '—'}</td>
                <td>{i.descricao}{i.cor_nome && i.cor_id !== p.cor_id && <small className="linha2">Cor: {i.cor_nome}</small>}</td>
                <td className="direita">{i.largura_mm ? `${numero(i.largura_mm)} × ${numero(i.altura_mm)}` : '—'}</td>
                <td className="direita">{i.quantidade}</td>
                <td className="direita">{dinheiro(i.preco_unit_centavos)}</td>
                <td className="direita">{dinheiro(i.preco_unit_centavos * i.quantidade)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="proposta-totais">
          <Totais t={p.totais} desconto={p.desconto_percentual} />
        </div>

        <section className="proposta-condicoes">
          {p.condicoes_pagamento && <p><strong>Pagamento:</strong> {p.condicao_nome ?? p.condicoes_pagamento}{p.condicao_nome && p.condicoes_pagamento !== p.condicao_nome && ` (${p.condicoes_pagamento})`}</p>}
          {p.parcelas_sugeridas.length > 1 && (
            <ul className="parcelas-proposta">
              {p.parcelas_sugeridas.map((pc, k) => (
                <li key={k}>
                  {pc.descricao}: <strong>{dinheiro(pc.valor_centavos)}</strong>{' '}
                  {pc.gatilho === 'aprovacao' ? 'na aprovação' : pc.gatilho === 'entrega' ? 'na entrega' : pc.gatilho === 'instalacao' ? 'após a instalação' : pc.vencimento && p.vencimentos_personalizados ? `em ${dataBR(pc.vencimento)}` : pc.vencimento ? `em ${Math.round((new Date(pc.vencimento + 'T12:00:00').getTime() - new Date(new Date().toLocaleDateString('en-CA') + 'T12:00:00').getTime()) / 86_400_000)} dias` : ''}
                </li>
              ))}
            </ul>
          )}
          {p.prazo_entrega && <p><strong>Prazo de entrega:</strong> {p.prazo_entrega}</p>}
          {p.observacoes && <p className="pre"><strong>Observações:</strong> {p.observacoes}</p>}
        </section>

        <footer className="proposta-rodape">
          {!semAssinatura && <div className="assinatura">
            <span />
            <p>De acordo — {p.cliente_nome}</p>
          </div>}
          <p>{empresa.nome}{(empresa.telefone || empresa.contato) && ` · ${empresa.telefone || empresa.contato}`}</p>
        </footer>
      </article>
  );
}
