import { Fragment, useEffect, useState } from 'react';
import { api, dataHora, type RegistroAuditoria } from '../api';

interface Resposta {
  registros: RegistroAuditoria[];
  pagina: number;
  temMais: boolean;
}

export function Auditoria() {
  const [pagina, setPagina] = useState(1);
  const [dados, setDados] = useState<Resposta | null>(null);
  const [aberto, setAberto] = useState<number | null>(null);

  useEffect(() => {
    api.get<Resposta>(`/auditoria?pagina=${pagina}`).then(setDados);
  }, [pagina]);

  return (
    <>
      <h1>Auditoria</h1>
      <p className="sub">Registro de todas as alterações feitas no sistema. Não pode ser editado nem apagado.</p>
      <table className="tabela">
        <thead>
          <tr><th>Data</th><th>Usuário</th><th>Ação</th><th>Registro</th><th></th></tr>
        </thead>
        <tbody>
          {dados?.registros.map((r) => (
            <Fragment key={r.id}>
              <tr>
                <td>{dataHora(r.criado_em)}</td>
                <td>{r.usuario_email}</td>
                <td>{r.acao}</td>
                <td>{r.entidade} #{r.entidade_id}</td>
                <td>
                  <button className="secundario" onClick={() => setAberto(aberto === r.id ? null : r.id)}>
                    {aberto === r.id ? 'Ocultar' : 'Detalhes'}
                  </button>
                </td>
              </tr>
              {aberto === r.id && (
                <tr className="detalhe">
                  <td colSpan={5}>
                    <div className="antes-depois">
                      <div><strong>Antes</strong><pre>{formatar(r.dados_antes)}</pre></div>
                      <div><strong>Depois</strong><pre>{formatar(r.dados_depois)}</pre></div>
                    </div>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
      <div className="paginacao">
        <button className="secundario" disabled={pagina === 1} onClick={() => setPagina(pagina - 1)}>Anterior</button>
        <span>Página {pagina}</span>
        <button className="secundario" disabled={!dados?.temMais} onClick={() => setPagina(pagina + 1)}>Próxima</button>
      </div>
    </>
  );
}

function formatar(json: string | null) {
  if (!json) return '—';
  try {
    return JSON.stringify(JSON.parse(json), null, 2);
  } catch {
    return json;
  }
}
