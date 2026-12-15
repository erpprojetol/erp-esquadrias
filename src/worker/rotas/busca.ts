import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../tipos';
import { pode } from '../permissoes';

/** Pesquisa global (Ctrl+K): procura em vários cadastros de uma vez, respeitando as permissões. */
export const rotasBusca = new Hono<AppEnv>()
  .get('/', async (c) => {
    const { q } = z.object({ q: z.string().trim().min(1).max(80) }).parse(c.req.query());
    const t = `%${q.replace(/[%_]/g, '')}%`;
    const perfil = c.get('usuario').perfil;
    const db = c.env.DB;
    const consultas: Promise<{ tipo: string; id: number; titulo: string; detalhe: string | null }[]>[] = [];
    const rodar = (tipo: string, sql: string, n: number) =>
      consultas.push(
        db
          .prepare(sql)
          .bind(...Array(n).fill(t))
          .all<{ id: number; titulo: string; detalhe: string | null }>()
          .then((r) => r.results.map((x) => ({ tipo, ...x }))),
      );
    if (pode(perfil, 'cadastros', false)) {
      rodar('cliente', `SELECT id, nome AS titulo, COALESCE(cidade, documento) AS detalhe FROM clientes WHERE ativo = 1 AND (nome LIKE ? OR nome_fantasia LIKE ? OR documento LIKE ? OR telefone LIKE ? OR whatsapp LIKE ?) LIMIT 5`, 5);
      rodar('fornecedor', `SELECT id, nome AS titulo, categoria AS detalhe FROM fornecedores WHERE ativo = 1 AND (nome LIKE ? OR nome_fantasia LIKE ? OR documento LIKE ?) LIMIT 4`, 3);
      rodar('material', `SELECT id, codigo || ' · ' || descricao AS titulo, categoria AS detalhe FROM materiais WHERE ativo = 1 AND (codigo LIKE ? OR descricao LIKE ?) LIMIT 5`, 2);
      rodar('tipologia', `SELECT id, codigo || ' · ' || nome AS titulo, abertura AS detalhe FROM tipologias WHERE ativo = 1 AND (codigo LIKE ? OR nome LIKE ?) LIMIT 5`, 2);
    }
    if (pode(perfil, 'pedidos', false)) {
      rodar(
        'orcamento',
        `SELECT o.id, 'Orçamento ' || printf('%04d/%d', o.seq, o.ano) || CASE WHEN o.revisao > 0 THEN '-R' || o.revisao ELSE '' END || ' · ' || c.nome AS titulo,
                COALESCE(o.obra_nome, o.status) AS detalhe
         FROM orcamentos o JOIN clientes c ON c.id = o.cliente_id
         WHERE c.nome LIKE ? OR o.obra_nome LIKE ? OR printf('%04d/%d', o.seq, o.ano) LIKE ? ORDER BY o.id DESC LIMIT 5`,
        3,
      );
      rodar(
        'pedido',
        `SELECT p.id, 'Pedido ' || printf('%04d/%d', p.seq, p.ano) || ' · ' || c.nome AS titulo, COALESCE(p.obra_nome, p.status) AS detalhe
         FROM pedidos p JOIN clientes c ON c.id = p.cliente_id
         WHERE c.nome LIKE ? OR p.obra_nome LIKE ? OR printf('%04d/%d', p.seq, p.ano) LIKE ? ORDER BY p.id DESC LIMIT 5`,
        3,
      );
    }
    if (pode(perfil, 'financeiro', false)) {
      rodar(
        'lancamento',
        `SELECT id, descricao AS titulo, (CASE tipo WHEN 'pagar' THEN 'A pagar' ELSE 'A receber' END) || ' · ' || printf('R$ %.2f', valor_centavos / 100.0) AS detalhe
         FROM lancamentos WHERE cancelado = 0 AND (descricao LIKE ? OR documento LIKE ?) ORDER BY id DESC LIMIT 5`,
        2,
      );
    }
    return c.json((await Promise.all(consultas)).flat());
  })

  /** Consulta de CEP (ViaCEP) feita pelo servidor, para preencher o endereço. */
  .get('/cep/:cep{[0-9]{8}}', async (c) => {
    try {
      const r = await fetch(`https://viacep.com.br/ws/${c.req.param('cep')}/json/`, { cf: { cacheTtl: 86400 } } as RequestInit);
      if (!r.ok) return c.json({ erro: 'CEP não encontrado.' }, 404);
      const d = (await r.json()) as Record<string, string | boolean>;
      if (d.erro) return c.json({ erro: 'CEP não encontrado.' }, 404);
      return c.json({ logradouro: d.logradouro, bairro: d.bairro, cidade: d.localidade, uf: d.uf });
    } catch {
      return c.json({ erro: 'Serviço de CEP indisponível.' }, 502);
    }
  });
