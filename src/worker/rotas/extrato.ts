import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../tipos';
import { exigirPermissao } from '../autenticacao';
import { registrarAuditoria } from '../auditoria';
import { ErroNegocio } from '../lib/crud';
import { somarDias } from '../lib/datas';
import { lerOFX } from '../lib/ofx';

/**
 * Importação de extrato bancário (OFX) e conciliação.
 * Para cada linha do extrato o sistema sugere: um pagamento/recebimento já lançado (só conciliar),
 * uma conta em aberto de mesmo valor (dar baixa) ou criar um lançamento novo já pago.
 */

interface ItemExtrato {
  id: number;
  conta_bancaria_id: number;
  fitid: string;
  data: string;
  valor_centavos: number;
  descricao: string | null;
  documento: string | null;
  situacao: string;
  baixa_id: number | null;
}

const diasEntre = (a: string, b: string) => Math.abs((Date.parse(a) - Date.parse(b)) / 86_400_000);

export const rotasExtrato = new Hono<AppEnv>()
  .use(exigirPermissao('financeiro'))

  .post('/importar', async (c) => {
    const d = z
      .object({ conta_bancaria_id: z.number().int().positive(), conteudo: z.string().min(20).max(3_000_000, 'Arquivo grande demais (máx. 3 MB).') })
      .strict()
      .parse(await c.req.json());
    const db = c.env.DB;
    const conta = await db.prepare('SELECT id, nome, ativo FROM contas_bancarias WHERE id = ?').bind(d.conta_bancaria_id).first<{ ativo: number; nome: string }>();
    if (!conta?.ativo) throw new ErroNegocio(400, 'Conta bancária inválida ou inativa.');
    let extrato;
    try {
      extrato = lerOFX(d.conteudo);
    } catch (e) {
      throw new ErroNegocio(400, e instanceof Error ? e.message : 'Não foi possível ler o arquivo.');
    }
    if (!extrato.transacoes.length) throw new ErroNegocio(400, 'O arquivo não tem movimentações.');
    const u = c.get('usuario');
    let novas = 0;
    for (let i = 0; i < extrato.transacoes.length; i += 40) {
      const lote = extrato.transacoes.slice(i, i + 40);
      const r = await db.batch(
        lote.map((t) =>
          db
            .prepare(
              `INSERT OR IGNORE INTO extrato_itens (conta_bancaria_id, fitid, data, valor_centavos, descricao, documento, usuario_id)
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(d.conta_bancaria_id, t.fitid, t.data, t.valor_centavos, t.descricao, t.documento, u.id),
        ),
      );
      novas += r.reduce((s, x) => s + (x.meta.changes ?? 0), 0);
    }
    const datas = extrato.transacoes.map((t) => t.data).sort();
    await registrarAuditoria(db, u, c.req.raw, {
      acao: 'importar_extrato', entidade: 'contas_bancarias', entidadeId: d.conta_bancaria_id,
      depois: { lidas: extrato.transacoes.length, novas, de: datas[0], ate: datas[datas.length - 1], conta_no_arquivo: extrato.conta },
    }).run();
    return c.json({
      lidas: extrato.transacoes.length,
      novas,
      ja_importadas: extrato.transacoes.length - novas,
      de: datas[0],
      ate: datas[datas.length - 1],
      conta_no_arquivo: [extrato.banco && `banco ${extrato.banco}`, extrato.agencia && `ag. ${extrato.agencia}`, extrato.conta && `conta ${extrato.conta}`].filter(Boolean).join(' · ') || null,
    });
  })

  /** Linhas do extrato com sugestões de conciliação. */
  .get('/', async (c) => {
    const q = z
      .object({ conta_bancaria_id: z.coerce.number().int().positive(), situacao: z.enum(['pendente', 'conciliado', 'ignorado']).default('pendente') })
      .parse(c.req.query());
    const db = c.env.DB;
    const { results: itens } = await db
      .prepare(
        `SELECT e.*, l.descricao AS lancamento_descricao, l.id AS lancamento_id
         FROM extrato_itens e LEFT JOIN baixas b ON b.id = e.baixa_id LEFT JOIN lancamentos l ON l.id = b.lancamento_id
         WHERE e.conta_bancaria_id = ? AND e.situacao = ? ORDER BY e.data DESC, e.id DESC LIMIT 500`,
      )
      .bind(q.conta_bancaria_id, q.situacao)
      .all<ItemExtrato & { lancamento_descricao: string | null }>();
    const contagem = await db
      .prepare('SELECT situacao, COUNT(*) AS n FROM extrato_itens WHERE conta_bancaria_id = ? GROUP BY situacao')
      .bind(q.conta_bancaria_id)
      .all<{ situacao: string; n: number }>();
    const totais = Object.fromEntries(contagem.results.map((r) => [r.situacao, r.n]));
    if (q.situacao !== 'pendente' || !itens.length) return c.json({ itens, totais });

    const datas = itens.map((i) => i.data).sort();
    const ini = somarDias(datas[0], -20);
    const fim = somarDias(datas[datas.length - 1], 20);
    // Pagamentos/recebimentos já lançados nesta conta e ainda não ligados a nenhuma linha do extrato.
    const { results: baixas } = await db
      .prepare(
        `SELECT b.id, b.data, b.valor_centavos + b.juros_centavos - b.desconto_centavos AS liquido, l.tipo, l.descricao,
                COALESCE(cl.nome, f.nome) AS pessoa
         FROM baixas b JOIN lancamentos l ON l.id = b.lancamento_id
         LEFT JOIN clientes cl ON cl.id = l.cliente_id LEFT JOIN fornecedores f ON f.id = l.fornecedor_id
         WHERE b.conta_bancaria_id = ? AND b.estornado = 0 AND b.data BETWEEN ? AND ?
           AND b.id NOT IN (SELECT baixa_id FROM extrato_itens WHERE baixa_id IS NOT NULL)`,
      )
      .bind(q.conta_bancaria_id, ini, fim)
      .all<{ id: number; data: string; liquido: number; tipo: string; descricao: string; pessoa: string | null }>();
    // Contas em aberto que podem ser esta movimentação.
    const { results: abertas } = await db
      .prepare(
        `SELECT v.id, v.tipo, v.descricao, v.vencimento, v.saldo_centavos, COALESCE(cl.nome, f.nome) AS pessoa
         FROM v_lancamentos v LEFT JOIN clientes cl ON cl.id = v.cliente_id LEFT JOIN fornecedores f ON f.id = v.fornecedor_id
         WHERE v.situacao IN ('aberto', 'parcial') AND (v.vencimento IS NULL OR v.vencimento BETWEEN ? AND ?)`,
      )
      .bind(somarDias(ini, -40), somarDias(fim, 40))
      .all<{ id: number; tipo: string; descricao: string; vencimento: string | null; saldo_centavos: number; pessoa: string | null }>();

    const usadas = new Set<number>();
    const comSugestao = itens.map((i) => {
      const tipo = i.valor_centavos > 0 ? 'receber' : 'pagar';
      const valor = Math.abs(i.valor_centavos);
      const jaLancada = baixas
        .filter((b) => !usadas.has(b.id) && b.tipo === tipo && b.liquido === valor && diasEntre(b.data, i.data) <= 5)
        .sort((a, b) => diasEntre(a.data, i.data) - diasEntre(b.data, i.data))[0];
      if (jaLancada) usadas.add(jaLancada.id);
      const contas = jaLancada
        ? []
        : abertas
            .filter((l) => l.tipo === tipo && l.saldo_centavos === valor)
            .sort((a, b) => diasEntre(a.vencimento ?? i.data, i.data) - diasEntre(b.vencimento ?? i.data, i.data))
            .slice(0, 3);
      return { ...i, sugestao_baixa: jaLancada ?? null, sugestao_contas: contas };
    });
    return c.json({ itens: comSugestao, totais });
  })

  .post('/:id{[0-9]+}/conciliar', async (c) => {
    const id = Number(c.req.param('id'));
    const d = z
      .discriminatedUnion('acao', [
        z.object({ acao: z.literal('vincular'), baixa_id: z.number().int().positive() }),
        z.object({ acao: z.literal('baixar'), lancamento_id: z.number().int().positive() }),
        z.object({
          acao: z.literal('criar'),
          descricao: z.string().trim().min(2).max(200),
          categoria_id: z.number().int().positive('Escolha a categoria'),
          cliente_id: z.number().int().positive().nullish(),
          fornecedor_id: z.number().int().positive().nullish(),
        }),
        z.object({ acao: z.literal('ignorar') }),
      ])
      .parse(await c.req.json());
    const db = c.env.DB;
    const u = c.get('usuario');
    const item = await db.prepare('SELECT * FROM extrato_itens WHERE id = ?').bind(id).first<ItemExtrato>();
    if (!item) throw new ErroNegocio(404, 'Linha do extrato não encontrada.');
    if (item.situacao !== 'pendente') throw new ErroNegocio(400, 'Esta linha já foi tratada.');
    const tipo = item.valor_centavos > 0 ? 'receber' : 'pagar';
    const valor = Math.abs(item.valor_centavos);
    const marcar = (baixaSql: string, ...binds: unknown[]) =>
      db
        .prepare(`UPDATE extrato_itens SET situacao = 'conciliado', baixa_id = ${baixaSql}, conciliado_em = strftime('%Y-%m-%dT%H:%M:%fZ','now'), usuario_id = ? WHERE id = ?`)
        .bind(...binds, u.id, id);
    const auditar = (depois: unknown) => registrarAuditoria(db, u, c.req.raw, { acao: 'conciliar_extrato', entidade: 'extrato_itens', entidadeId: id, antes: item, depois });

    if (d.acao === 'ignorar') {
      await db.batch([db.prepare("UPDATE extrato_itens SET situacao = 'ignorado', usuario_id = ? WHERE id = ?").bind(u.id, id), auditar(d)]);
    } else if (d.acao === 'vincular') {
      const b = await db
        .prepare('SELECT b.*, l.tipo FROM baixas b JOIN lancamentos l ON l.id = b.lancamento_id WHERE b.id = ?')
        .bind(d.baixa_id)
        .first<{ conta_bancaria_id: number; estornado: number; tipo: string }>();
      if (!b || b.estornado) throw new ErroNegocio(400, 'Pagamento não encontrado.');
      if (b.conta_bancaria_id !== item.conta_bancaria_id) throw new ErroNegocio(400, 'O pagamento é de outra conta bancária.');
      if (b.tipo !== tipo) throw new ErroNegocio(400, tipo === 'receber' ? 'Esta linha é uma entrada; escolha um recebimento.' : 'Esta linha é uma saída; escolha um pagamento.');
      if (await db.prepare('SELECT id FROM extrato_itens WHERE baixa_id = ?').bind(d.baixa_id).first())
        throw new ErroNegocio(400, 'Este pagamento já está ligado a outra linha do extrato.');
      await db.batch([db.prepare('UPDATE baixas SET conciliado = 1 WHERE id = ?').bind(d.baixa_id), marcar('?', d.baixa_id), auditar(d)]);
    } else if (d.acao === 'baixar') {
      const l = await db.prepare('SELECT * FROM v_lancamentos WHERE id = ?').bind(d.lancamento_id).first<{ tipo: string; cancelado: number; saldo_centavos: number }>();
      if (!l || l.cancelado) throw new ErroNegocio(400, 'Conta não encontrada.');
      if (l.tipo !== tipo) throw new ErroNegocio(400, 'O tipo da conta não combina com a movimentação (entrada × saída).');
      if (valor > l.saldo_centavos) throw new ErroNegocio(400, 'O valor do extrato é maior que o saldo em aberto da conta.');
      await db.batch([
        db
          .prepare(
            `INSERT INTO baixas (lancamento_id, data, valor_centavos, conta_bancaria_id, forma, observacao, conciliado, usuario_id)
             VALUES (?, ?, ?, ?, 'transferencia', 'Baixa pelo extrato bancário', 1, ?)`,
          )
          .bind(d.lancamento_id, item.data, valor, item.conta_bancaria_id, u.id),
        marcar('(SELECT MAX(id) FROM baixas)'),
        auditar(d),
      ]);
    } else {
      const cat = await db.prepare('SELECT tipo FROM plano_contas WHERE id = ?').bind(d.categoria_id).first<{ tipo: string }>();
      if (!cat) throw new ErroNegocio(400, 'Categoria não encontrada.');
      if ((tipo === 'receber') !== (cat.tipo === 'receita')) throw new ErroNegocio(400, tipo === 'receber' ? 'Use uma categoria de receita.' : 'Use uma categoria de despesa.');
      await db.batch([
        db
          .prepare(
            `INSERT INTO lancamentos (tipo, descricao, cliente_id, fornecedor_id, categoria_id, conta_bancaria_id, valor_centavos, vencimento, competencia, documento, observacoes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Criado pela conciliação do extrato bancário')`,
          )
          .bind(tipo, d.descricao, tipo === 'receber' ? d.cliente_id ?? null : null, tipo === 'pagar' ? d.fornecedor_id ?? null : null, d.categoria_id, item.conta_bancaria_id, valor, item.data, item.data, item.documento),
        db
          .prepare(
            `INSERT INTO baixas (lancamento_id, data, valor_centavos, conta_bancaria_id, forma, observacao, conciliado, usuario_id)
             VALUES ((SELECT MAX(id) FROM lancamentos), ?, ?, ?, 'transferencia', 'Lançado pelo extrato bancário', 1, ?)`,
          )
          .bind(item.data, valor, item.conta_bancaria_id, u.id),
        marcar('(SELECT MAX(id) FROM baixas)'),
        auditar(d),
      ]);
    }
    return c.json({ ok: true });
  })

  /** Volta a linha para pendente. A baixa criada continua no lançamento (estorne lá, se for o caso). */
  .post('/:id{[0-9]+}/desfazer', async (c) => {
    const id = Number(c.req.param('id'));
    const db = c.env.DB;
    const item = await db.prepare('SELECT * FROM extrato_itens WHERE id = ?').bind(id).first<ItemExtrato>();
    if (!item || item.situacao === 'pendente') throw new ErroNegocio(400, 'Nada a desfazer.');
    await db.batch([
      ...(item.baixa_id ? [db.prepare('UPDATE baixas SET conciliado = 0 WHERE id = ?').bind(item.baixa_id)] : []),
      db.prepare("UPDATE extrato_itens SET situacao = 'pendente', baixa_id = NULL, conciliado_em = NULL WHERE id = ?").bind(id),
      registrarAuditoria(db, c.get('usuario'), c.req.raw, { acao: 'desfazer_conciliacao', entidade: 'extrato_itens', entidadeId: id, antes: item }),
    ]);
    return c.json({ ok: true });
  });
