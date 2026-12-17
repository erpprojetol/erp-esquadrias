import { useEffect, useState, type FormEvent } from 'react';
import { api, ErroApi } from '../api';

const CAMPOS: { chave: string; rotulo: string; ajuda?: string; tipo?: 'textarea' | 'condicao' | 'prazo' }[] = [
  { chave: 'markup_padrao', rotulo: 'Margem padrão (% sobre o custo)', ajuda: 'Usada em todo orçamento novo. Ex.: 80 = preço é o custo + 80%.' },
  { chave: 'validade_dias', rotulo: 'Validade da proposta (dias)' },
  { chave: 'aliquota_impostos', rotulo: 'Impostos sobre vendas (% médio)', ajuda: 'Ex.: alíquota efetiva do Simples. Usado para estimar a margem real de cada pedido.' },
  { chave: 'condicao_padrao_id', rotulo: 'Condição de pagamento padrão', tipo: 'condicao' },
  { chave: 'prazo_padrao_id', rotulo: 'Prazo de entrega padrão', tipo: 'prazo' },
  { chave: 'observacoes_proposta', rotulo: 'Observações padrão da proposta', tipo: 'textarea' },
  { chave: 'empresa_nome', rotulo: 'Nome fantasia' },
  { chave: 'empresa_razao_social', rotulo: 'Razão social' },
  { chave: 'empresa_cnpj', rotulo: 'CNPJ' },
  { chave: 'empresa_ie', rotulo: 'Inscrição estadual' },
  { chave: 'empresa_endereco', rotulo: 'Endereço', ajuda: 'Rua, número, bairro, cidade/UF e CEP.' },
  { chave: 'empresa_telefone', rotulo: 'Telefone / WhatsApp' },
  { chave: 'empresa_email', rotulo: 'E-mail' },
  { chave: 'empresa_contato', rotulo: 'Site ou outro contato (opcional)' },
];

export function Configuracoes() {
  const [valores, setValores] = useState<Record<string, string> | null>(null);
  const [listas, setListas] = useState<{ condicao: { id: number; nome: string }[]; prazo: { id: number; nome: string }[] }>({ condicao: [], prazo: [] });
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  useEffect(() => {
    api.get<Record<string, string>>('/configuracoes').then(setValores);
    Promise.all([api.get<any[]>('/cadastros/condicoes?situacao=ativos'), api.get<any[]>('/cadastros/prazos?situacao=ativos')]).then(([condicao, prazo]) =>
      setListas({ condicao, prazo }),
    );
  }, []);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    try {
      setValores(await api.put('/configuracoes', Object.fromEntries(CAMPOS.map((c) => [c.chave, valores![c.chave] ?? '']))));
      setMsg({ tipo: 'ok', texto: 'Configurações salvas. Valem para os próximos orçamentos.' });
    } catch (err) {
      setMsg({ tipo: 'erro', texto: err instanceof ErroApi ? [err.message, ...(err.detalhes?.map((d) => `${d.campo}: ${d.mensagem}`) ?? [])].join(' ') : 'Erro ao salvar.' });
    }
  }

  if (!valores) return <div className="cartao vazio">Carregando…</div>;
  return (
    <>
      <h1>Padrões do sistema</h1>
      <p className="sub">Valores padrão dos orçamentos e dados que aparecem na proposta.</p>
      {msg && <div className={`aviso ${msg.tipo}`}>{msg.texto}</div>}
      <form className="cartao grade-campos" onSubmit={salvar} style={{ maxWidth: 820 }}>
        {CAMPOS.map((c) => [
          c.chave === 'empresa_nome' && (
            <div key="titulo-empresa" className="campo inteira secao-config">
              <h2>Dados da empresa</h2>
              <small>Aparecem no cabeçalho da proposta (na tela, no PDF e no link enviado ao cliente).</small>
            </div>
          ),
          <label key={c.chave} className={`campo ${c.tipo === 'textarea' || ['empresa_nome', 'empresa_razao_social', 'empresa_endereco'].includes(c.chave) ? 'inteira' : 'metade'}`}>
            <span>{c.rotulo}</span>
            {c.tipo === 'condicao' || c.tipo === 'prazo' ? (
              <select value={valores[c.chave] ?? ''} onChange={(e) => setValores({ ...valores, [c.chave]: e.target.value })}>
                <option value="">—</option>
                {listas[c.tipo].map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
              </select>
            ) : c.tipo === 'textarea' ? (
              <textarea rows={3} value={valores[c.chave] ?? ''} onChange={(e) => setValores({ ...valores, [c.chave]: e.target.value })} />
            ) : (
              <input value={valores[c.chave] ?? ''} onChange={(e) => setValores({ ...valores, [c.chave]: e.target.value })} />
            )}
            {c.ajuda && <small>{c.ajuda}</small>}
          </label>,
        ])}
        <div className="campo inteira"><button type="submit" style={{ alignSelf: 'flex-start' }}>Salvar configurações</button></div>
      </form>
    </>
  );
}
