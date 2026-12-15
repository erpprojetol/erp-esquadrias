import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';

type Toast = { id: number; texto: string; tipo: 'ok' | 'erro' };
let seq = 0;

/** Mostra uma notificação rápida no canto da tela. */
export function avisar(texto: string, tipo: 'ok' | 'erro' = 'ok') {
  window.dispatchEvent(new CustomEvent('erp-toast', { detail: { id: ++seq, texto, tipo } }));
}

export function Toasts() {
  const [lista, setLista] = useState<Toast[]>([]);
  useEffect(() => {
    const h = (e: Event) => {
      const t = (e as CustomEvent<Toast>).detail;
      setLista((l) => [...l, t]);
      setTimeout(() => setLista((l) => l.filter((x) => x.id !== t.id)), 3500);
    };
    window.addEventListener('erp-toast', h);
    return () => window.removeEventListener('erp-toast', h);
  }, []);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {lista.map((t) => (
        <div key={t.id} className={`toast ${t.tipo}`}>
          {t.tipo === 'ok' ? <Check size={16} /> : <X size={16} />}
          {t.texto}
        </div>
      ))}
    </div>
  );
}
