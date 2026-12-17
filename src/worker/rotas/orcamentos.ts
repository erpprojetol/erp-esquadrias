import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../tipos';
import { exigirPermissao } from '../autenticacao';
import { registrarAuditoria } from '../auditoria';
import { ErroNegocio } from '../lib/crud';
import { calcularTotais, custoTipologia, precoComMarkup } from '../lib/precificacao';
import { lerConfiguracoes } from './configuracoes';
import { receberDasParcelas } from '../lib/financeiro';
import { opsExcluirPedido, resumoExclusao, verificarPermissaoExclusao } from '../lib/exclusao';
import { hojeBR, somarDias } from '../lib/datas';
import { descreverCondicao, gerarParcelas, preverEntrega, type Condicao, type Prazo } from '../lib/condicoes';

type Orcamento = Record<string, any> & {
  id: number;
  ano: number;
  seq: number;
  revisao: number;
  cliente_id: number;
  obra_nome: string | null;
  obra_endereco: string | null;
  status: string;
  markup_percentual: number;
  desconto_percentual: number;
  frete_centavos: number;
  instalacao_centavos: number;
  cor_id: number | null;
  validade: string | null;
  cliente_nome: string;
  [k: string]: any;
};
type ItemOrc = Record<string, any> & {
  id: number;
  tipologia_id: number | null;
  largura_mm: number | null;
  altura_mm: number | null;
  quantidade: number;
  cor_id: number | null;
  custo_unit_centavos: number;
  markup_percentual: number;
  preco_unit_centavos: number;
  preco_manual: number;
};

const txt = (max: number) => z.string().trim().max(max).nullish().transform((v) => (v ? v : null));
const dataISO = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida')
  .nullish()
  .or(z.literal(''))
  .transform((v) => (v ? v : null));
const centavos = z.number().int().min(0).max(10_000_000_000);
const idOpc = z.number().int().positive().nullish().transform((v) => v ?? null);

const esquemaCabecalho = z
  .object({
    cliente_id: z.number().int().positive(),
    obra_nome: txt(200),
    obra_endereco: txt(300),
    validade: dataISO,
    cor_id: idOpc,
    markup_percentual: z.number().min(0).max(1000),
    desconto_percentual: z.number().min(0).max(100),
    frete_centavos: centavos,
    instalacao_centavos: centavos,
    condicao_pagamento_id: idOpc,
    prazo_entrega_id: idOpc,
    observacoes: txt(2000),
    observacoes_internas: txt(2000),
    vendedor_id: z.number().int().positive().optional(),
    /** Datas escolhidas para as parcelas com data, na ordem das parcelas (null = usa a sugerida). */
    vencimentos: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable()).max(60).nullish(),
  })
  .strict();

const esquemaNovo = z
  .object({ cliente_id: z.number().int().positive(), obra_nome: txt(200), obra_endereco: txt(300) })
  .strict();

const esquemaItem = z
  .object({
    ambiente: txt(100),
    tipologia_id: idOpc,
    descricao: txt(300),
    largura_mm: z.number().int().positive().max(100_000).nullish().transform((v) => v ?? null),
    altura_mm: z.number().int().positive().max(100_000).nullish().transform((v) => v ?? null),
    quantidade: z.number().int().min(1).max(100_000),
    cor_id: idOpc,
    markup_percentual: z.number().min(0).max(1000).nullish().transform((v) => v ?? null),
    preco_manual: z.boolean().default(false),
    preco_unit_centavos: centavos.nullish().transform((v) => v ?? null),
    custo_unit_centavos: centavos.nullish().transform((v) => v ?? null), // só para item avulso
  })
  .strict()
  .superRefine((d, ctx) => {
    if (d.tipologia_id && (!d.largura_mm || !d.altura_mm))
      ctx.addIssue({ code: 'custom', path: ['largura_mm'], message: 'Informe largura e altura' });
    if (!d.tipologia_id && !d.descricao) ctx.addIssue({ code: 'custom', path: ['descricao'], message: 'Informe a descrição do item' });
    if ((d.preco_manual || !d.tipologia_id) && d.preco_unit_centavos == null)
      ctx.addIssue({ code: 'custom', path: ['preco_unit_centavos'], message: 'Informe o preço' });
  });

export const numeroOrcamento = (o: { seq: number; ano: number; revisao: number }) =>
  `${String(o.seq).padStart(4, '0')}/${o.ano}${o.revisao ? `-R${o.revisao}` : ''}`;

const SQL_ORC = `
  SELECT o.*, c.nome AS cliente_nome, c.documento AS cliente_documento, c.telefone AS cliente_telefone,
         c.whatsapp AS cliente_whatsapp, c.email AS cliente_email, c.cidade AS cliente_cidade, c.uf AS cliente_uf,
         cr.nome AS cor_nome, u.nome AS vendedor_nome, p.id AS pedido_id, p.seq AS pedido_seq, p.ano AS pedido_ano,
         cp.nome AS condicao_nome, pe.nome AS prazo_nome
  FROM orcamentos o
  LEFT JOIN condicoes_pagamento cp ON cp.id = o.condicao_pagamento_id
  LEFT JOIN prazos_entrega pe ON pe.id = o.prazo_entrega_id
  JOIN clientes c ON c.id = o.cliente_id
  LEFT JOIN cores cr ON cr.id = o.cor_id
  LEFT JOIN usuarios u ON u.id = o.vendedor_id
  LEFT JOIN pedidos p ON p.orcamento_id = o.id`;

const SQL_ITENS_ORC = `
  SELECT i.*, t.codigo AS tipologia_codigo, cr.nome AS cor_nome
  FROM orcamento_itens i
  LEFT JOIN tipologias t ON t.id = i.tipologia_id
  LEFT JOIN cores cr ON cr.id = i.cor_id
  WHERE i.orcamento_id = ? ORDER BY i.ordem, i.id`;

export async function carregarOrcamento(db: D1Database, id: number) {
  const orc = await db.prepare(`${SQL_ORC} WHERE o.id = ?`).bind(id).first<Orcamento>();
  if (!orc) throw new ErroNegocio(404, 'Orçamento não encontrado.');
  const { results: itens } = await db.prepare(SQL_ITENS_ORC).bind(id).all<ItemOrc>();
  const totais = calcularTotais(orc, itens);
  const hoje = hojeBR();
  const [cond, prazo] = await Promise.all([
    orc.condicao_pagamento_id ? db.prepare('SELECT * FROM condicoes_pagamento WHERE id = ?').bind(orc.condicao_pagamento_id).first<Condicao>() : null,
    orc.prazo_entrega_id ? db.prepare('SELECT * FROM prazos_entrega WHERE id = ?').bind(orc.prazo_entrega_id).first<Prazo>() : null,
  ]);
  return {
    ...orc,
    numero: numeroOrcamento(orc as any),
    itens,
    totais,
    /** Parcelas e previsão considerando aprovação hoje (usadas na proposta e na aprovação). */
    parcelas_sugeridas: cond ? aplicarVencimentos(gerarParcelas(cond, totais.total_centavos, hoje), orc.vencimentos_json) : [],
    vencimentos_personalizados: !!orc.vencimentos_json,
    previsao_sugerida: prazo ? preverEntrega(prazo, hoje) : null,
  };
}

/** Troca as datas sugeridas pelas escolhidas no orçamento (só nas parcelas com data). */
function aplicarVencimentos<T extends { gatilho: string; vencimento: string | null }>(parcelas: T[], json: string | null | undefined): T[] {
  if (!json) return parcelas;
  let datas: (string | null)[] = [];
  try {
    datas = JSON.parse(json);
  } catch {
    return parcelas;
  }
  return parcelas.map((p, i) => (p.gatilho === 'data' && datas[i] ? { ...p, vencimento: datas[i] } : p));
}

/** Mantém os textos da proposta coerentes com a condição e o prazo escolhidos. */
async function textosCondicao(db: D1Database, condicaoId: number | null, prazoId: number | null) {
  const [cond, prazo] = await Promise.all([
    condicaoId ? db.prepare('SELECT * FROM condicoes_pagamento WHERE id = ?').bind(condicaoId).first<Condicao>() : null,
    prazoId ? db.prepare('SELECT * FROM prazos_entrega WHERE id = ?').bind(prazoId).first<Prazo>() : null,
  ]);
  if (condicaoId && !cond) throw new ErroNegocio(400, 'Condição de pagamento não encontrada.');
  if (prazoId && !prazo) throw new ErroNegocio(400, 'Prazo de entrega não encontrado.');
  return { condicoes_pagamento: cond ? descreverCondicao(cond) : null, prazo_entrega: prazo ? prazo.nome : null };
}

function exigirEditavel(orc: Orcamento) {
  if (!['rascunho', 'enviado'].includes(orc.status))
    throw new ErroNegocio(400, 'Este orçamento não pode mais ser alterado. Duplique-o para criar uma nova revisão.');
}

/** Monta os campos calculados de um item (custo, preço e detalhamento). */
async function montarItem(db: D1Database, orc: Orcamento, d: z.infer<typeof esquemaItem>) {
  const corId = d.cor_id ?? orc.cor_id;
  const markup = d.markup_percentual ?? orc.markup_percentual;
  let custo = d.custo_unit_centavos ?? 0;
  let descricao = d.descricao;
  let calculo: string | null = null;
  if (d.tipologia_id) {
    const r = await custoTipologia(db, d.tipologia_id, d.largura_mm!, d.altura_mm!, corId);
    custo = r.calculo.total_centavos;
    descricao = descricao ?? r.tipologia.nome;
    calculo = JSON.stringify(r.calculo);
  }
  const manual = d.preco_manual || !d.tipologia_id;
  return {
    ambiente: d.ambiente,
    tipologia_id: d.tipologia_id,
    descricao: descricao!,
    largura_mm: d.largura_mm,
    altura_mm: d.altura_mm,
    quantidade: d.quantidade,
    cor_id: d.tipologia_id ? corId : d.cor_id,
    custo_unit_centavos: custo,
    markup_percentual: markup,
    preco_unit_centavos: manual ? d.preco_unit_centavos! : precoComMarkup(custo, markup),
    preco_manual: manual ? 1 : 0,
    calculo_json: calculo,
  };
}

const auditar = (c: any, acao: string, id: number, antes?: unknown, depois?: unknown) =>
  registrarAuditoria(c.env.DB, c.get('usuario'), c.req.raw, { acao, entidade: 'orcamentos', entidadeId: id, antes, depois });

const AGORA = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";

export const rotasOrcamentos = new Hono<AppEnv>()
  .use(exigirPermissao('pedidos'))

  .get('/', async (c) => {
    const q = z
      .object({ busca: z.string().trim().max(100).optional(), status: z.string().max(20).optional() })
      .parse(c.req.query());
    const where: string[] = [];
    const binds: unknown[] = [];
    if (q.status) {
      where.push('o.status = ?');
      binds.push(q.status);
    }
    if (q.busca) {
      const termo = `%${q.busca.replace(/[%_]/g, '')}%`;
      where.push("(c.nome LIKE ? OR o.obra_nome LIKE ? OR printf('%04d/%d', o.seq, o.ano) LIKE ?)");
      binds.push(termo, termo, termo);
    }
    const { results } = await c.env.DB.prepare(
      `SELECT o.id, o.ano, o.seq, o.revisao, o.status, o.obra_nome, o.validade, o.criado_em, o.atualizado_em,
              o.desconto_percentual, o.frete_centavos, o.instalacao_centavos, c.nome AS cliente_nome,
              p.id AS pedido_id,
              (SELECT COALESCE(SUM(i.preco_unit_centavos * i.quantidade), 0) FROM orcamento_itens i WHERE i.orcamento_id = o.id) AS subtotal_centavos,
              (SELECT COALESCE(SUM(i.custo_unit_centavos * i.quantidade), 0) FROM orcamento_itens i WHERE i.orcamento_id = o.id) AS custo_centavos,
              (SELECT COUNT(*) FROM orcamento_itens i WHERE i.orcamento_id = o.id) AS total_itens
       FROM orcamentos o JOIN clientes c ON c.id = o.cliente_id LEFT JOIN pedidos p ON p.orcamento_id = o.id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY o.id DESC LIMIT 300`,
    )
      .bind(...binds)
      .all<any>();
    return c.json(
      results.map((o) => {
        const desconto = Math.round((o.subtotal_centavos * o.desconto_percentual) / 100);
        return { ...o, numero: numeroOrcamento(o), total_centavos: o.subtotal_centavos - desconto + o.frete_centavos + o.instalacao_centavos };
      }),
    );
  })

  .post('/', async (c) => {
    const d = esquemaNovo.parse(await c.req.json());
    const db = c.env.DB;
    const cli = await db.prepare('SELECT id FROM clientes WHERE id = ? AND ativo = 1').bind(d.cliente_id).first();
    if (!cli) throw new ErroNegocio(400, 'Cliente não encontrado ou inativo.');
    const cfg = await lerConfiguracoes(db);
    const ano = Number(hojeBR().slice(0, 4));
    const validade = somarDias(hojeBR(), Number(cfg.validade_dias || 15));
    const condId = Number(cfg.condicao_padrao_id) || null;
    const prazoId = Number(cfg.prazo_padrao_id) || null;
    const textos = await textosCondicao(db, condId, prazoId).catch(() => ({ condicoes_pagamento: null, prazo_entrega: null }));
    const novo = await db
      .prepare(
        `INSERT INTO orcamentos (ano, seq, cliente_id, obra_nome, obra_endereco, validade, markup_percentual, condicao_pagamento_id, prazo_entrega_id,
           condicoes_pagamento, prazo_entrega, observacoes, vendedor_id)
         VALUES (?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM orcamentos WHERE ano = ?), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
      )
      .bind(ano, ano, d.cliente_id, d.obra_nome, d.obra_endereco, validade, Number(cfg.markup_padrao || 0), condId, prazoId,
        textos.condicoes_pagamento, textos.prazo_entrega, cfg.observacoes_proposta || null, c.get('usuario').id)
      .first<Orcamento>();
    await auditar(c, 'criar', novo!.id, undefined, novo).run();
    return c.json(novo, 201);
  })

  /** Prévia das parcelas de uma condição para o total do orçamento (para escolher as datas antes de salvar). */
  .post('/:id{[0-9]+}/simular-parcelas', async (c) => {
    const { condicao_pagamento_id } = z.object({ condicao_pagamento_id: z.number().int().positive() }).parse(await c.req.json());
    const db = c.env.DB;
    const orc = await carregarOrcamento(db, Number(c.req.param('id')));
    const cond = await db.prepare('SELECT * FROM condicoes_pagamento WHERE id = ?').bind(condicao_pagamento_id).first<Condicao>();
    if (!cond) throw new ErroNegocio(404, 'Condição de pagamento não encontrada.');
    return c.json(gerarParcelas(cond, orc.totais.total_centavos, hojeBR()));
  })

  /** Usuários que podem ser escolhidos como vendedor (com o % de comissão de cada um). */
  .get('/vendedores', async (c) => {
    const { results } = await c.env.DB.prepare(
      "SELECT id, nome, comissao_percentual FROM usuarios WHERE ativo = 1 AND perfil IN ('admin', 'comercial') ORDER BY nome",
    ).all();
    return c.json(results);
  })

  .get('/:id{[0-9]+}', async (c) => c.json(await carregarOrcamento(c.env.DB, Number(c.req.param('id')))))

  .put('/:id{[0-9]+}', async (c) => {
    const id = Number(c.req.param('id'));
    const db = c.env.DB;
    const antes = await db.prepare('SELECT * FROM orcamentos WHERE id = ?').bind(id).first<Orcamento>();
    if (!antes) throw new ErroNegocio(404, 'Orçamento não encontrado.');
    exigirEditavel(antes);
    const entrada = esquemaCabecalho.parse(await c.req.json());
    if (entrada.vendedor_id && !(await db.prepare('SELECT id FROM usuarios WHERE id = ? AND ativo = 1').bind(entrada.vendedor_id).first()))
      throw new ErroNegocio(400, 'Vendedor não encontrado.');
    const { vencimentos, ...resto } = entrada;
    // Trocou a condição sem mandar datas: volta para as datas sugeridas.
    const vencimentos_json =
      vencimentos === undefined
        ? resto.condicao_pagamento_id === antes.condicao_pagamento_id ? antes.vencimentos_json ?? null : null
        : vencimentos && vencimentos.some(Boolean) ? JSON.stringify(vencimentos) : null;
    const d = { ...resto, vencimentos_json, ...(await textosCondicao(db, resto.condicao_pagamento_id, resto.prazo_entrega_id)) };
    const cols = Object.keys(d) as (keyof typeof d)[];
    const ops = [
      db.prepare(`UPDATE orcamentos SET ${cols.map((k) => `${k} = ?`).join(', ')}, atualizado_em = ${AGORA} WHERE id = ?`).bind(...cols.map((k) => d[k]), id),
    ];
    // Mudou a margem padrão: itens que seguiam a margem anterior acompanham a nova.
    if (d.markup_percentual !== antes.markup_percentual) {
      ops.push(
        db
          .prepare(
            `UPDATE orcamento_itens SET markup_percentual = ?, preco_unit_centavos = CAST(ROUND(custo_unit_centavos * (1 + ? / 100.0)) AS INTEGER)
             WHERE orcamento_id = ? AND preco_manual = 0 AND markup_percentual = ?`,
          )
          .bind(d.markup_percentual, d.markup_percentual, id, antes.markup_percentual),
      );
    }
    ops.push(auditar(c, 'alterar', id, antes, d));
    await db.batch(ops);
    return c.json(await carregarOrcamento(db, id));
  })

  // ---------- Itens ----------
  .post('/:id{[0-9]+}/itens', async (c) => {
    const id = Number(c.req.param('id'));
    const db = c.env.DB;
    const orc = await db.prepare('SELECT * FROM orcamentos WHERE id = ?').bind(id).first<Orcamento>();
    if (!orc) throw new ErroNegocio(404, 'Orçamento não encontrado.');
    exigirEditavel(orc);
    const item = await montarItem(db, orc, esquemaItem.parse(await c.req.json()));
    const cols = Object.keys(item) as (keyof typeof item)[];
    await db.batch([
      db
        .prepare(
          `INSERT INTO orcamento_itens (orcamento_id, ordem, ${cols.join(', ')})
           VALUES (?, (SELECT COALESCE(MAX(ordem), -1) + 1 FROM orcamento_itens WHERE orcamento_id = ?), ${cols.map(() => '?').join(', ')})`,
        )
        .bind(id, id, ...cols.map((k) => item[k])),
      db.prepare(`UPDATE orcamentos SET atualizado_em = ${AGORA} WHERE id = ?`).bind(id),
      auditar(c, 'incluir_item', id, undefined, { ...item, calculo_json: undefined }),
    ]);
    return c.json(await carregarOrcamento(db, id), 201);
  })

  .put('/:id{[0-9]+}/itens/:item{[0-9]+}', async (c) => {
    const id = Number(c.req.param('id'));
    const itemId = Number(c.req.param('item'));
    const db = c.env.DB;
    const orc = await db.prepare('SELECT * FROM orcamentos WHERE id = ?').bind(id).first<Orcamento>();
    if (!orc) throw new ErroNegocio(404, 'Orçamento não encontrado.');
    exigirEditavel(orc);
    const antes = await db.prepare('SELECT * FROM orcamento_itens WHERE id = ? AND orcamento_id = ?').bind(itemId, id).first();
    if (!antes) throw new ErroNegocio(404, 'Item não encontrado.');
    const item = await montarItem(db, orc, esquemaItem.parse(await c.req.json()));
    const cols = Object.keys(item) as (keyof typeof item)[];
    await db.batch([
      db.prepare(`UPDATE orcamento_itens SET ${cols.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...cols.map((k) => item[k]), itemId),
      db.prepare(`UPDATE orcamentos SET atualizado_em = ${AGORA} WHERE id = ?`).bind(id),
      auditar(c, 'alterar_item', id, { ...antes, calculo_json: undefined }, { ...item, calculo_json: undefined }),
    ]);
    return c.json(await carregarOrcamento(db, id));
  })

  .delete('/:id{[0-9]+}/itens/:item{[0-9]+}', async (c) => {
    const id = Number(c.req.param('id'));
    const itemId = Number(c.req.param('item'));
    const db = c.env.DB;
    const orc = await db.prepare('SELECT * FROM orcamentos WHERE id = ?').bind(id).first<Orcamento>();
    if (!orc) throw new ErroNegocio(404, 'Orçamento não encontrado.');
    exigirEditavel(orc);
    const antes = await db.prepare('SELECT * FROM orcamento_itens WHERE id = ? AND orcamento_id = ?').bind(itemId, id).first();
    if (!antes) throw new ErroNegocio(404, 'Item não encontrado.');
    await db.batch([
      db.prepare('DELETE FROM orcamento_itens WHERE id = ?').bind(itemId),
      db.prepare(`UPDATE orcamentos SET atualizado_em = ${AGORA} WHERE id = ?`).bind(id),
      auditar(c, 'excluir_item', id, { ...antes, calculo_json: undefined }),
    ]);
    return c.json(await carregarOrcamento(db, id));
  })

  /** Recalcula os custos com os preços atuais dos materiais. */
  .post('/:id{[0-9]+}/recalcular', async (c) => {
    const id = Number(c.req.param('id'));
    const db = c.env.DB;
    const orc = await db.prepare('SELECT * FROM orcamentos WHERE id = ?').bind(id).first<Orcamento>();
    if (!orc) throw new ErroNegocio(404, 'Orçamento não encontrado.');
    exigirEditavel(orc);
    const { results } = await db.prepare('SELECT * FROM orcamento_itens WHERE orcamento_id = ? AND tipologia_id IS NOT NULL').bind(id).all<ItemOrc>();
    const ops = [];
    for (const i of results) {
      const r = await custoTipologia(db, i.tipologia_id!, i.largura_mm!, i.altura_mm!, i.cor_id);
      const custo = r.calculo.total_centavos;
      const preco = i.preco_manual ? i.preco_unit_centavos : precoComMarkup(custo, i.markup_percentual);
      ops.push(
        db.prepare('UPDATE orcamento_itens SET custo_unit_centavos = ?, preco_unit_centavos = ?, calculo_json = ? WHERE id = ?').bind(custo, preco, JSON.stringify(r.calculo), i.id),
      );
    }
    ops.push(db.prepare(`UPDATE orcamentos SET atualizado_em = ${AGORA} WHERE id = ?`).bind(id));
    ops.push(auditar(c, 'recalcular', id));
    await db.batch(ops);
    return c.json(await carregarOrcamento(db, id));
  })

  // ---------- Situação ----------
  /** O que será apagado junto com o orçamento (para o aviso antes de excluir). */
  .get('/:id{[0-9]+}/exclusao', async (c) => c.json(await resumoExclusaoOrcamento(c.env.DB, Number(c.req.param('id')))))

  /** Exclui o orçamento e os itens. Se ele já virou pedido, o pedido vai junto (com as contas a receber). */
  .delete('/:id{[0-9]+}', async (c) => {
    const id = Number(c.req.param('id'));
    z.object({ confirmo: z.literal(true) }).parse(await c.req.json().catch(() => ({})));
    const db = c.env.DB;
    const u = c.get('usuario');
    const r = await resumoExclusaoOrcamento(db, id);
    const orc = await db.prepare('SELECT * FROM orcamentos WHERE id = ?').bind(id).first();
    const itens = await db.prepare('SELECT * FROM orcamento_itens WHERE orcamento_id = ?').bind(id).all();
    let pedido: Awaited<ReturnType<typeof opsExcluirPedido>> | null = null;
    if (r.pedido) {
      verificarPermissaoExclusao(u, r.pedido);
      pedido = await opsExcluirPedido(db, r.pedido.pedido.id);
    }
    await db.batch([
      registrarAuditoria(db, u, c.req.raw, {
        acao: 'excluir', entidade: 'orcamentos', entidadeId: id,
        antes: { orcamento: orc, itens: itens.results, pedido: pedido?.snapshot ?? null },
      }),
      ...(pedido?.ops ?? []),
      db.prepare('UPDATE orcamentos SET origem_id = NULL WHERE origem_id = ?').bind(id),
      db.prepare('DELETE FROM propostas_links WHERE orcamento_id = ?').bind(id),
      db.prepare('DELETE FROM orcamento_itens WHERE orcamento_id = ?').bind(id),
      db.prepare('DELETE FROM orcamentos WHERE id = ?').bind(id),
    ]);
    return c.json({ ok: true });
  })

  .post('/:id{[0-9]+}/situacao', async (c) => {
    const id = Number(c.req.param('id'));
    const { status, motivo } = z
      .object({ status: z.enum(['rascunho', 'enviado', 'recusado', 'cancelado']), motivo: txt(500) })
      .parse(await c.req.json());
    const db = c.env.DB;
    const orc = await db.prepare('SELECT * FROM orcamentos WHERE id = ?').bind(id).first<Orcamento>();
    if (!orc) throw new ErroNegocio(404, 'Orçamento não encontrado.');
    const permitidos: Record<string, string[]> = {
      rascunho: ['enviado', 'recusado', 'cancelado'],
      enviado: ['rascunho', 'recusado', 'cancelado'],
      recusado: ['rascunho'],
      cancelado: ['rascunho'],
      aprovado: [],
    };
    if (!permitidos[orc.status]?.includes(status)) throw new ErroNegocio(400, `Não é possível passar de "${orc.status}" para "${status}".`);
    await db.batch([
      db.prepare(`UPDATE orcamentos SET status = ?, motivo_recusa = ?, atualizado_em = ${AGORA} WHERE id = ?`).bind(status, status === 'recusado' ? motivo : null, id),
      auditar(c, `situacao_${status}`, id, { status: orc.status }, { status, motivo }),
    ]);
    return c.json(await carregarOrcamento(db, id));
  })

  /** Cria uma nova revisão (cópia editável) do orçamento. */
  .post('/:id{[0-9]+}/duplicar', async (c) => {
    const id = Number(c.req.param('id'));
    const db = c.env.DB;
    const orc = await db.prepare('SELECT * FROM orcamentos WHERE id = ?').bind(id).first<Orcamento>();
    if (!orc) throw new ErroNegocio(404, 'Orçamento não encontrado.');
    // Orçamento aprovado vira base de um orçamento NOVO; os demais ganham nova revisão.
    let ano = orc.ano;
    let seq = orc.seq;
    let revisao: number;
    if (orc.status === 'aprovado') {
      ano = Number(hojeBR().slice(0, 4));
      seq = (await db.prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM orcamentos WHERE ano = ?').bind(ano).first<{ n: number }>())!.n;
      revisao = 0;
    } else {
      revisao = (await db.prepare('SELECT MAX(revisao) + 1 AS n FROM orcamentos WHERE ano = ? AND seq = ?').bind(ano, seq).first<{ n: number }>())!.n;
    }
    const cfg = await lerConfiguracoes(db);
    const validade = somarDias(hojeBR(), Number(cfg.validade_dias || 15));
    const novo = await db
      .prepare(
        `INSERT INTO orcamentos (ano, seq, revisao, origem_id, cliente_id, obra_nome, obra_endereco, validade, cor_id, markup_percentual,
           desconto_percentual, frete_centavos, instalacao_centavos, condicao_pagamento_id, prazo_entrega_id, condicoes_pagamento, prazo_entrega,
           observacoes, observacoes_internas, vendedor_id)
         SELECT ?, ?, ?, id, cliente_id, obra_nome, obra_endereco, ?, cor_id,
           markup_percentual, desconto_percentual, frete_centavos, instalacao_centavos, condicao_pagamento_id, prazo_entrega_id,
           condicoes_pagamento, prazo_entrega, observacoes, observacoes_internas, ?
         FROM orcamentos o WHERE id = ? RETURNING id`,
      )
      .bind(ano, seq, revisao, validade, c.get('usuario').id, id)
      .first<{ id: number }>();
    await db.batch([
      db
        .prepare(
          `INSERT INTO orcamento_itens (orcamento_id, ordem, ambiente, tipologia_id, descricao, largura_mm, altura_mm, quantidade, cor_id,
             custo_unit_centavos, markup_percentual, preco_unit_centavos, preco_manual, calculo_json)
           SELECT ?, ordem, ambiente, tipologia_id, descricao, largura_mm, altura_mm, quantidade, cor_id,
             custo_unit_centavos, markup_percentual, preco_unit_centavos, preco_manual, calculo_json
           FROM orcamento_itens WHERE orcamento_id = ?`,
        )
        .bind(novo!.id, id),
      auditar(c, 'duplicar', novo!.id, undefined, { origem_id: id }),
    ]);
    return c.json(await carregarOrcamento(db, novo!.id), 201);
  })

  /** Aprova o orçamento e gera o pedido com as parcelas de recebimento. */
  .post('/:id{[0-9]+}/aprovar', async (c) => {
    const d = esquemaAprovacao.parse(await c.req.json());
    const u = c.get('usuario');
    const pid = await aprovarOrcamento(c.env.DB, Number(c.req.param('id')), d, { id: u.id, nome: u.nome, email: u.email }, c.req.raw);
    return c.json({ pedido_id: pid }, 201);
  })

  /** Cria (ou renova) o link da proposta para o cliente aprovar online. O token só aparece aqui. */
  .post('/:id{[0-9]+}/link', async (c) => {
    const id = Number(c.req.param('id'));
    const db = c.env.DB;
    const orc = await carregarOrcamento(db, id);
    if (!['rascunho', 'enviado'].includes(orc.status)) throw new ErroNegocio(400, 'Só orçamentos em rascunho ou enviados podem ser enviados ao cliente.');
    if (!orc.itens.length) throw new ErroNegocio(400, 'O orçamento não tem itens.');
    const token = gerarToken();
    const expira = orc.validade && orc.validade >= hojeBR() ? orc.validade : somarDias(hojeBR(), 15);
    const u = c.get('usuario');
    await db.batch([
      db.prepare('UPDATE propostas_links SET revogado = 1 WHERE orcamento_id = ? AND revogado = 0 AND resposta IS NULL').bind(id),
      db.prepare('INSERT INTO propostas_links (orcamento_id, token_hash, expira_em, criado_por) VALUES (?, ?, ?, ?)').bind(id, await hashToken(token), expira, u.id),
      ...(orc.status === 'rascunho' ? [db.prepare(`UPDATE orcamentos SET status = 'enviado', atualizado_em = ${AGORA} WHERE id = ?`).bind(id)] : []),
      auditar(c, 'gerar_link', id, undefined, { expira_em: expira }),
    ]);
    return c.json({ token, expira_em: expira }, 201);
  })

  /** Situação do link enviado ao cliente (visualizações e resposta). */
  .get('/:id{[0-9]+}/link', async (c) => {
    const l = await c.env.DB.prepare(
      `SELECT id, expira_em, revogado, visualizacoes, visualizado_em, resposta, resposta_nome, resposta_mensagem, respondido_em, criado_em
       FROM propostas_links WHERE orcamento_id = ? ORDER BY id DESC LIMIT 1`,
    )
      .bind(Number(c.req.param('id')))
      .first();
    return c.json(l ?? null);
  });

export const esquemaAprovacao = z.object({
  previsao_entrega: dataISO,
  parcelas: z
    .array(
      z.object({
        descricao: z.string().trim().min(1).max(100),
        valor_centavos: z.number().int().positive(),
        vencimento: dataISO,
        gatilho: z.enum(['data', 'aprovacao', 'entrega', 'instalacao', 'conclusao']),
      }),
    )
    .min(1, 'Informe ao menos uma parcela')
    .max(60),
});

interface Quem { id: number | null; nome: string; email: string }

/** Aprova e gera o pedido, as parcelas e as contas a receber. Usado pelo sistema e pelo link do cliente. */
export async function aprovarOrcamento(db: D1Database, id: number, d: z.infer<typeof esquemaAprovacao>, quem: Quem, req: Request, extras: D1PreparedStatement[] = [], nota?: string) {
  const orc = await carregarOrcamento(db, id);
  if (!['rascunho', 'enviado'].includes(orc.status)) throw new ErroNegocio(400, 'Só orçamentos em rascunho ou enviados podem ser aprovados.');
  if (!orc.itens.length) throw new ErroNegocio(400, 'O orçamento não tem itens.');
  const jaAprovado = await db.prepare("SELECT id FROM orcamentos WHERE ano = ? AND seq = ? AND status = 'aprovado'").bind(orc.ano, orc.seq).first();
  if (jaAprovado) throw new ErroNegocio(400, 'Outra revisão deste orçamento já foi aprovada.');
  const soma = d.parcelas.reduce((s, p) => s + p.valor_centavos, 0);
  if (soma !== orc.totais.total_centavos)
    throw new ErroNegocio(400, `A soma das parcelas (${(soma / 100).toFixed(2)}) é diferente do total do orçamento (${(orc.totais.total_centavos / 100).toFixed(2)}).`);
  for (const p of d.parcelas) if (p.gatilho === 'data' && !p.vencimento) throw new ErroNegocio(400, `Informe o vencimento da parcela "${p.descricao}".`);

  const ano = Number(hojeBR().slice(0, 4));
  const pedido = await db
    .prepare(
      `INSERT INTO pedidos (ano, seq, orcamento_id, cliente_id, obra_nome, obra_endereco, previsao_entrega, valor_total_centavos, custo_orcado_centavos)
       VALUES (?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM pedidos WHERE ano = ?), ?, ?, ?, ?, ?, ?, ?) RETURNING id, seq, ano`,
    )
    .bind(ano, ano, id, orc.cliente_id, orc.obra_nome, orc.obra_endereco, d.previsao_entrega, orc.totais.total_centavos, orc.totais.custo_centavos)
    .first<{ id: number; seq: number; ano: number }>();
  const pid = pedido!.id;
  const hoje = hojeBR();
  await db.batch([
    // Congela o percentual de comissão do vendedor no momento da venda.
    db
      .prepare(
        `UPDATE orcamentos SET status = 'aprovado', atualizado_em = ${AGORA},
           comissao_percentual = COALESCE(comissao_percentual, (SELECT comissao_percentual FROM usuarios WHERE id = orcamentos.vendedor_id), 0)
         WHERE id = ?`,
      )
      .bind(id),
    // Outras revisões abertas do mesmo orçamento são canceladas.
    db
      .prepare(`UPDATE orcamentos SET status = 'cancelado', atualizado_em = ${AGORA} WHERE ano = ? AND seq = ? AND id <> ? AND status IN ('rascunho', 'enviado')`)
      .bind(orc.ano, orc.seq, id),
    ...d.parcelas.map((p, i) =>
      db
        .prepare('INSERT INTO pedido_parcelas (pedido_id, ordem, descricao, valor_centavos, vencimento, gatilho) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(pid, i, p.descricao, p.valor_centavos, p.vencimento ?? (p.gatilho === 'aprovacao' ? hoje : null), p.gatilho),
    ),
    receberDasParcelas(db, pid),
    db
      .prepare('INSERT INTO pedido_historico (pedido_id, status, anotacao, usuario_id, usuario_nome) VALUES (?, ?, ?, ?, ?)')
      .bind(pid, 'medicao', nota ?? `Pedido gerado a partir do orçamento ${orc.numero}. Parcelas lançadas em contas a receber.`, quem.id, quem.nome),
    registrarAuditoria(db, quem as any, req, { acao: 'aprovar', entidade: 'orcamentos', entidadeId: id, antes: { status: orc.status }, depois: { status: 'aprovado', pedido_id: pid, parcelas: d.parcelas } }),
    ...extras,
  ]);
  return pid;
}

/** Token aleatório de 32 bytes (base64url) para o link público. */
export function gerarToken() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function hashToken(token: string) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  return [...h].map((x) => x.toString(16).padStart(2, '0')).join('');
}

async function resumoExclusaoOrcamento(db: D1Database, id: number) {
  const o = await db
    .prepare('SELECT o.id, o.seq, o.ano, o.revisao, o.status, c.nome AS cliente_nome, (SELECT COUNT(*) FROM orcamento_itens i WHERE i.orcamento_id = o.id) AS itens FROM orcamentos o JOIN clientes c ON c.id = o.cliente_id WHERE o.id = ?')
    .bind(id)
    .first<{ id: number; seq: number; ano: number; revisao: number; status: string; cliente_nome: string; itens: number }>();
  if (!o) throw new ErroNegocio(404, 'Orçamento não encontrado.');
  const p = await db.prepare('SELECT id FROM pedidos WHERE orcamento_id = ?').bind(id).first<{ id: number }>();
  return {
    orcamento: { numero: numeroOrcamento(o), cliente_nome: o.cliente_nome, status: o.status, itens: o.itens },
    pedido: p ? await resumoExclusao(db, p.id) : null,
  };
}
