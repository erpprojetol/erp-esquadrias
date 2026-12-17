import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { CircleCheck, MessageSquareText, Printer } from 'lucide-react';
import { api, ErroApi } from '../api';
import { dinheiro } from '../formato';
import { dataBR } from '../componentes/Modal';
import { DocumentoProposta, type DadosEmpresa, type DadosProposta } from './vendas/Proposta';

type Situacao = 'aberta' | 'aprovada' | 'ajuste_solicitado' | 'expirada' | 'indisponivel';
type Dados = DadosProposta & {
  situacao: Situacao;
  resposta_nome: string | null;
  respondido_em: string | null;
  expira_em: string;
  empresa: DadosEmpresa & { nome: string };
};

/** Página que o cliente abre pelo link do WhatsApp: vê a proposta e aprova (ou pede ajuste). Sem login. */
export function PropostaPublica() {
  const { token } = useParams();
  const [d, setD] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [modo, setModo] = useState<'ver' | 'aprovar' | 'ajuste'>('ver');

  const carregar = () =>
    api
      .get<Dados>(`/publico/proposta/${token}`)
      .then((r) => {
        setD(r);
        document.title = `Proposta ${r.numero} · ${r.empresa.nome}`;
      })
      .catch((e) => setErro(e instanceof ErroApi ? e.message : 'Não foi possível abrir a proposta.'));
  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (erro && !d)
    return (
      <div className="publica">
        <div className="publica-aviso cartao"><img src="/marca/logo-projetol-escuro.svg" alt="Projetol" className="publica-logo" /><h1>Link indisponível</h1><p>{erro}</p></div>
      </div>
    );
  if (!d) return <div className="publica"><p className="suave" style={{ textAlign: 'center', marginTop: '4rem' }}>Abrindo a proposta…</p></div>;

  return (
    <div className="publica">
      <div className="publica-barra nao-imprimir">
        {d.situacao === 'aberta' && (
          <>
            <div>
              <strong>Proposta {d.numero}</strong>
              <span>Total {dinheiro(d.totais.total_centavos)} · válida até {dataBR(d.expira_em)}</span>
            </div>
            <div className="publica-acoes">
              <button className="secundario" onClick={() => setModo('ajuste')}><MessageSquareText size={16} /> Pedir ajuste</button>
              <button className="aprovar" onClick={() => setModo('aprovar')}><CircleCheck size={17} /> Aprovar proposta</button>
            </div>
          </>
        )}
        {d.situacao === 'aprovada' && (
          <div className="publica-status ok"><CircleCheck size={20} /> <span>Proposta aprovada{d.resposta_nome ? ` por ${d.resposta_nome}` : ''}{d.respondido_em ? ` em ${dataBR(d.respondido_em)}` : ''}. Obrigado! Entraremos em contato para agendar a medição.</span></div>
        )}
        {d.situacao === 'ajuste_solicitado' && <div className="publica-status"><MessageSquareText size={20} /> <span>Recebemos seu pedido de ajuste. Em breve enviaremos uma proposta atualizada.</span></div>}
        {d.situacao === 'expirada' && <div className="publica-status alerta"><span>A validade desta proposta terminou. Fale com a gente para receber uma proposta atualizada.</span></div>}
        {d.situacao === 'indisponivel' && <div className="publica-status alerta"><span>Esta proposta não está mais disponível para aprovação.</span></div>}
        <button className="secundario icone-imprimir" onClick={() => window.print()} aria-label="Imprimir ou salvar PDF"><Printer size={16} /></button>
      </div>

      <div className="publica-doc">
        <DocumentoProposta p={d} empresa={d.empresa} semAssinatura />
      </div>

      {modo === 'aprovar' && <Aprovar d={d} token={token!} aoFechar={() => setModo('ver')} aoConcluir={carregar} />}
      {modo === 'ajuste' && <Ajuste token={token!} aoFechar={() => setModo('ver')} aoConcluir={carregar} />}
    </div>
  );
}

function Janela({ titulo, children, aoFechar }: { titulo: string; children: React.ReactNode; aoFechar: () => void }) {
  return (
    <div className="modal-fundo" onClick={(e) => e.target === e.currentTarget && aoFechar()}>
      <div className="modal publica-modal" role="dialog" aria-modal="true" aria-label={titulo}>
        <header><h2>{titulo}</h2><button className="icone" onClick={aoFechar} aria-label="Fechar">×</button></header>
        {children}
      </div>
    </div>
  );
}

function Aprovar({ d, token, aoFechar, aoConcluir }: { d: Dados; token: string; aoFechar: () => void; aoConcluir: () => void }) {
  const [nome, setNome] = useState('');
  const [documento, setDocumento] = useState('');
  const [aceite, setAceite] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      await api.post(`/publico/proposta/${token}/aprovar`, { nome, documento: documento || null, aceite });
      aoFechar();
      aoConcluir();
    } catch (err) {
      setErro(err instanceof ErroApi ? [err.message, ...(err.detalhes?.map((x) => x.mensagem) ?? [])].join(' ') : 'Não foi possível aprovar. Tente de novo.');
      setEnviando(false);
    }
  }
  return (
    <Janela titulo="Aprovar proposta" aoFechar={aoFechar}>
      <form onSubmit={enviar} className="publica-form">
        <div className="publica-resumo">
          <span>Proposta {d.numero}</span>
          <strong>{dinheiro(d.totais.total_centavos)}</strong>
          {d.condicao_nome && <small>{d.condicao_nome}</small>}
        </div>
        {erro && <div className="aviso erro">{erro}</div>}
        <label>Seu nome completo<input value={nome} onChange={(e) => setNome(e.target.value)} required minLength={3} maxLength={120} autoComplete="name" /></label>
        <label>CPF ou CNPJ <span className="suave">(opcional)</span><input value={documento} onChange={(e) => setDocumento(e.target.value)} maxLength={20} inputMode="numeric" /></label>
        <label className="check-inline"><input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} /> Li e concordo com os itens, valores e condições desta proposta.</label>
        <button type="submit" className="aprovar" disabled={!aceite || nome.trim().length < 3 || enviando}><CircleCheck size={17} /> {enviando ? 'Aprovando…' : 'Confirmar aprovação'}</button>
        <small className="suave">Registramos seu nome, a data e a hora da aprovação.</small>
      </form>
    </Janela>
  );
}

function Ajuste({ token, aoFechar, aoConcluir }: { token: string; aoFechar: () => void; aoConcluir: () => void }) {
  const [nome, setNome] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    try {
      await api.post(`/publico/proposta/${token}/ajuste`, { nome, mensagem });
      aoFechar();
      aoConcluir();
    } catch (err) {
      setErro(err instanceof ErroApi ? [err.message, ...(err.detalhes?.map((x) => x.mensagem) ?? [])].join(' ') : 'Não foi possível enviar.');
    }
  }
  return (
    <Janela titulo="Pedir ajuste na proposta" aoFechar={aoFechar}>
      <form onSubmit={enviar} className="publica-form">
        {erro && <div className="aviso erro">{erro}</div>}
        <label>Seu nome<input value={nome} onChange={(e) => setNome(e.target.value)} required minLength={3} maxLength={120} autoComplete="name" /></label>
        <label>O que você gostaria de mudar?<textarea value={mensagem} onChange={(e) => setMensagem(e.target.value)} rows={4} required minLength={5} maxLength={1000} placeholder="Ex.: trocar a cor para preto, incluir mais uma janela no quarto…" /></label>
        <button type="submit"><MessageSquareText size={16} /> Enviar pedido de ajuste</button>
      </form>
    </Janela>
  );
}
