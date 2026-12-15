import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

export function Modal(p: { titulo: string; aoFechar: () => void; children: ReactNode; rodape?: ReactNode; largo?: boolean }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && p.aoFechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [p]);
  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && p.aoFechar()}>
      <div className={`modal ${p.largo ? 'largo' : ''}`} role="dialog" aria-modal="true" aria-label={p.titulo}>
        <header>
          <h2>{p.titulo}</h2>
          <button type="button" className="fechar" onClick={p.aoFechar} aria-label="Fechar">
            <X size={18} />
          </button>
        </header>
        <div className="modal-corpo">{p.children}</div>
        {p.rodape && <footer>{p.rodape}</footer>}
      </div>
    </div>
  );
}

export const STATUS_ORCAMENTO: Record<string, string> = {
  rascunho: 'Rascunho',
  enviado: 'Enviado',
  aprovado: 'Aprovado',
  recusado: 'Recusado',
  cancelado: 'Cancelado',
};

export const ETAPAS_PEDIDO: { chave: string; rotulo: string; acao: string }[] = [
  { chave: 'medicao', rotulo: 'Medição', acao: 'Medição concluída' },
  { chave: 'producao', rotulo: 'Produção', acao: 'Produção concluída' },
  { chave: 'pronto', rotulo: 'Pronto p/ entrega', acao: 'Iniciar instalação' },
  { chave: 'instalacao', rotulo: 'Instalação', acao: 'Concluir pedido' },
  { chave: 'concluido', rotulo: 'Concluído', acao: '' },
];

export const ROTULO_ETAPA: Record<string, string> = Object.fromEntries([
  ...ETAPAS_PEDIDO.map((e) => [e.chave, e.rotulo]),
  ['cancelado', 'Cancelado'],
]);

export const dataBR = (iso?: string | null) => (iso ? new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString('pt-BR') : '—');
