import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../tipos';
import { exigirPermissao } from '../autenticacao';
import { registrarAuditoria } from '../auditoria';

const CHAVES = {
  markup_padrao: z.string().regex(/^\d{1,4}([.,]\d{1,2})?$/, 'Informe um percentual').transform((v) => v.replace(',', '.')),
  validade_dias: z.string().regex(/^\d{1,3}$/, 'Informe o número de dias'),
  condicao_padrao_id: z.string().regex(/^\d*$/),
  prazo_padrao_id: z.string().regex(/^\d*$/),
  aliquota_impostos: z.string().regex(/^\d{1,2}([.,]\d{1,2})?$/, 'Informe um percentual').transform((v) => v.replace(',', '.')),
  empresa_nome: z.string().min(1).max(200),
  empresa_contato: z.string().max(500),
  empresa_razao_social: z.string().max(200),
  empresa_cnpj: z.string().max(20),
  empresa_ie: z.string().max(30),
  empresa_endereco: z.string().max(300),
  empresa_telefone: z.string().max(60),
  empresa_email: z.string().max(200),
  observacoes_proposta: z.string().max(2000),
} as const;

export async function lerConfiguracoes(db: D1Database): Promise<Record<string, string>> {
  const { results } = await db.prepare('SELECT chave, valor FROM configuracoes').all<{ chave: string; valor: string }>();
  return Object.fromEntries(results.map((r) => [r.chave, r.valor]));
}

export const rotasConfiguracoes = new Hono<AppEnv>()
  // Leitura liberada a quem está logado (a proposta usa nome e contato da empresa).
  .get('/', async (c) => c.json(await lerConfiguracoes(c.env.DB)))
  .put('/', exigirPermissao('configuracoes'), async (c) => {
    const dados = z.object(CHAVES).partial().strict().parse(await c.req.json());
    const db = c.env.DB;
    const antes = await lerConfiguracoes(db);
    await db.batch([
      ...Object.entries(dados).map(([k, v]) =>
        db
          .prepare("INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor, atualizado_em = strftime('%Y-%m-%dT%H:%M:%fZ','now')")
          .bind(k, String(v).trim()),
      ),
      registrarAuditoria(db, c.get('usuario'), c.req.raw, { acao: 'alterar', entidade: 'configuracoes', antes, depois: dados }),
    ]);
    return c.json(await lerConfiguracoes(db));
  });
