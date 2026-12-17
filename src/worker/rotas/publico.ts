import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../tipos';
import { ErroNegocio } from '../lib/crud';
import { hojeBR } from '../lib/datas';
import { lerConfiguracoes } from './configuracoes';
import { aprovarOrcamento, carregarOrcamento, esquemaAprovacao, hashToken } from './orcamentos';

/**
 * Rotas abertas (sem login) para o cliente ver e aprovar a proposta pelo link.
 * Segurança: o token tem 256 bits aleatórios e só o hash fica no banco; o link expira
 * na validade do orçamento, é revogado quando um novo é gerado e só aceita uma resposta.
 * Nada de custo, margem ou dado interno sai por aqui.
 */

interface Link {
  id: number;
  orcamento_id: number;
  expira_em: string;
  revogado: number;
  resposta: string | null;
  resposta_nome: string | null;
  respondido_em: string | null;
}

const token = z.string().regex(/^[A-Za-z0-9_-]{40,60}$/);

async function buscarLink(db: D1Database, t: string) {
  const ok = token.safeParse(t);
  if (!ok.success) throw new ErroNegocio(404, 'Link inválido ou expirado.');
  const l = await db.prepare('SELECT * FROM propostas_links WHERE token_hash = ?').bind(await hashToken(t)).first<Link>();
  if (!l || l.revogado) throw new ErroNegocio(404, 'Este link não é mais válido. Peça um novo link à empresa.');
  return l;
}

function situacao(l: Link, statusOrc: string) {
  if (l.resposta === 'aprovado' || statusOrc === 'aprovado') return 'aprovada';
  if (l.resposta === 'ajuste') return 'ajuste_solicitado';
  if (!['rascunho', 'enviado'].includes(statusOrc)) return 'indisponivel';
  if (l.expira_em < hojeBR()) return 'expirada';
  return 'aberta';
}

export const rotasPublico = new Hono<AppEnv>()
  .get('/proposta/:token', async (c) => {
    const db = c.env.DB;
    const l = await buscarLink(db, c.req.param('token'));
    const [o, cfg]: [any, Record<string, string>] = await Promise.all([carregarOrcamento(db, l.orcamento_id), lerConfiguracoes(db)]);
    await db
      .prepare(`UPDATE propostas_links SET visualizacoes = visualizacoes + 1, visualizado_em = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`)
      .bind(l.id)
      .run();
    return c.json({
      situacao: situacao(l, o.status),
      resposta_nome: l.resposta_nome,
      respondido_em: l.respondido_em,
      expira_em: l.expira_em,
      empresa: {
        nome: cfg.empresa_nome ?? 'Projetol', razao_social: cfg.empresa_razao_social ?? null, cnpj: cfg.empresa_cnpj ?? null, ie: cfg.empresa_ie ?? null,
        endereco: cfg.empresa_endereco ?? null, telefone: cfg.empresa_telefone ?? null, email: cfg.empresa_email ?? null, contato: cfg.empresa_contato ?? null,
      },
      numero: o.numero,
      criado_em: o.criado_em,
      validade: o.validade,
      cliente_nome: o.cliente_nome,
      obra_nome: o.obra_nome,
      obra_endereco: o.obra_endereco,
      cor_nome: o.cor_nome,
      cor_id: o.cor_id,
      itens: o.itens.map((i: any) => ({
        id: i.id, ambiente: i.ambiente, descricao: i.descricao, cor_id: i.cor_id, cor_nome: i.cor_nome,
        largura_mm: i.largura_mm, altura_mm: i.altura_mm, quantidade: i.quantidade, preco_unit_centavos: i.preco_unit_centavos,
      })),
      totais: {
        subtotal_centavos: o.totais.subtotal_centavos, desconto_centavos: o.totais.desconto_centavos,
        instalacao_centavos: o.totais.instalacao_centavos, frete_centavos: o.totais.frete_centavos, total_centavos: o.totais.total_centavos,
      },
      desconto_percentual: o.desconto_percentual,
      condicao_nome: o.condicao_nome,
      condicoes_pagamento: o.condicoes_pagamento,
      parcelas_sugeridas: o.parcelas_sugeridas,
      vencimentos_personalizados: o.vencimentos_personalizados,
      prazo_entrega: o.prazo_entrega,
      previsao_sugerida: o.previsao_sugerida,
      observacoes: o.observacoes,
    });
  })

  .post('/proposta/:token/aprovar', async (c) => {
    const db = c.env.DB;
    const l = await buscarLink(db, c.req.param('token'));
    const d = z
      .object({
        nome: z.string().trim().min(3, 'Informe seu nome completo').max(120),
        documento: z.string().trim().max(20).nullish().transform((v) => v || null),
        aceite: z.literal(true, 'Marque que concorda com a proposta'),
      })
      .strict()
      .parse(await c.req.json());
    const o = await carregarOrcamento(db, l.orcamento_id);
    const sit = situacao(l, o.status);
    if (sit !== 'aberta')
      throw new ErroNegocio(400, sit === 'expirada' ? 'A validade desta proposta terminou. Peça uma proposta atualizada.' : 'Esta proposta não está mais disponível para aprovação.');
    const parcelas = o.parcelas_sugeridas.length
      ? o.parcelas_sugeridas
      : [{ descricao: 'Pagamento', valor_centavos: o.totais.total_centavos, vencimento: null, gatilho: 'aprovacao' as const }];
    const aprov = esquemaAprovacao.parse({ previsao_entrega: o.previsao_sugerida ?? null, parcelas });
    const ip = c.req.header('CF-Connecting-IP') ?? null;
    const quem = `${d.nome}${d.documento ? ` (${d.documento})` : ''}`;
    const pid = await aprovarOrcamento(
      db, l.orcamento_id, aprov,
      { id: null, nome: `${d.nome} · cliente, pelo link`, email: 'cliente (link da proposta)' },
      c.req.raw,
      [
        db
          .prepare(
            `UPDATE propostas_links SET resposta = 'aprovado', resposta_nome = ?, resposta_documento = ?, resposta_ip = ?,
               respondido_em = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND resposta IS NULL`,
          )
          .bind(d.nome, d.documento, ip, l.id),
      ],
      `Proposta ${o.numero} aprovada pelo cliente pelo link: ${quem}. Parcelas lançadas em contas a receber.`,
    );
    return c.json({ ok: true, pedido: pid ? true : false });
  })

  .post('/proposta/:token/ajuste', async (c) => {
    const db = c.env.DB;
    const l = await buscarLink(db, c.req.param('token'));
    const d = z
      .object({
        nome: z.string().trim().min(3, 'Informe seu nome').max(120),
        mensagem: z.string().trim().min(5, 'Conte o que deseja ajustar').max(1000),
      })
      .strict()
      .parse(await c.req.json());
    const o = await carregarOrcamento(db, l.orcamento_id);
    if (situacao(l, o.status) !== 'aberta') throw new ErroNegocio(400, 'Esta proposta não está mais aberta.');
    await db
      .prepare(
        `UPDATE propostas_links SET resposta = 'ajuste', resposta_nome = ?, resposta_mensagem = ?, resposta_ip = ?,
           respondido_em = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND resposta IS NULL`,
      )
      .bind(d.nome, d.mensagem, c.req.header('CF-Connecting-IP') ?? null, l.id)
      .run();
    return c.json({ ok: true });
  });
