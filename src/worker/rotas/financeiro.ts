import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../tipos';
import { exigirPermissao } from '../autenticacao';
import { registrarAuditoria } from '../auditoria';
import { crud, ErroNegocio } from '../lib/crud';
import { hojeBR, somarDias, somarMeses } from '../lib/datas';
import { SQL_SALDOS } from '../lib/financeiro';
import { sincronizarFolha } from '../lib/folha';

const txt = (max: number) => z.string().trim().max(max).nullish().transform((v) => (v ? v : null));
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida');
const dataOpc = data.nullish().or(z.literal('')).transform((v) => (v ? v : null));
const centavos = z.number().int().min(0).max(100_000_000_000);
const idOpc = z.number().int().positive().nullish().transform((v) => v ?? null);
const AGORA = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";

// ---------- Cadastros do financeiro ----------
const esquemaConta = z
  .object({
    nome: z.string().trim().min(1, 'Informe o nome').max(100),
    tipo: z.enum(['corrente', 'poupanca', 'caixa', 'cartao', 'aplicacao']),
    banco: txt(100),
    agencia: txt(20),
    numero: txt(30),
    saldo_inicial_centavos: z.number().int().min(-100_000_000_000).max(100_000_000_000),
    data_saldo_inicial: dataOpc,
    observacoes: txt(1000),
  })
  .strict();

const GRUPOS = [
  'receita_bruta', 'deducoes', 'custo_material', 'custo_servico', 'despesa_pessoal', 'despesa_administrativa',
  'despesa_comercial', 'despesa_financeira', 'receita_financeira', 'impostos_lucro', 'investimento', 'outras',
] as const;

const esquemaCategoria = z
  .object({
    codigo: z.string().trim().min(1, 'Informe o código').max(20),
    nome: z.string().trim().min(2, 'Informe o nome').max(120),
    tipo: z.enum(['receita', 'despesa']),
    grupo: z.enum(GRUPOS),
    linha_custo: z
      .union([z.enum(['perfis', 'vidros', 'ferragens', 'insumos', 'mao_obra', 'obra', 'comissoes', 'outros']), z.literal('')])
      .nullish()
      .transform((v) => (v ? v : null)),
    observacoes: txt(1000),
  })
  .strict()
  .superRefine((d, ctx) => {
    const soReceita = ['receita_bruta', 'receita_financeira'];
    const soDespesa = GRUPOS.filter((g) => !soReceita.includes(g) && g !== 'outras');
    if (d.tipo === 'receita' && soDespesa.includes(d.grupo as any))
      ctx.addIssue({ code: 'custom', path: ['grupo'], message: 'Grupo de despesa em categoria de receita' });
    if (d.tipo === 'despesa' && soReceita.includes(d.grupo))
      ctx.addIssue({ code: 'custom', path: ['grupo'], message: 'Grupo de receita em categoria de despesa' });
  });

const esquemaCentro = z.object({ nome: z.string().trim().min(1, 'Informe o nome').max(100), observacoes: txt(1000) }).strict();

// ---------- Lançamentos ----------
const esquemaLancamento = z
  .object({
    tipo: z.enum(['receber', 'pagar']),
    descricao: z.string().trim().min(2, 'Informe a descrição').max(200),
    cliente_id: idOpc,
    fornecedor_id: idOpc,
    pedido_id: idOpc,
    categoria_id: z.number().int().positive({ message: 'Escolha a categoria' }),
    centro_custo_id: idOpc,
    conta_bancaria_id: idOpc,
    valor_centavos: z.number().int().positive('Informe o valor').max(100_000_000_000),
    vencimento: data,
    competencia: dataOpc,
    documento: txt(60),
    observacoes: txt(2000),
  })
  .strict();

const esquemaNovoLancamento = esquemaLancamento.extend({
  repeticao: z
    .object({
      modo: z.enum(['parcelar', 'repetir']),
      vezes: z.number().int().min(2).max(120),
      intervalo: z.enum(['semanal', 'quinzenal', 'mensal', 'anual']),
    })
    .nullish(),
  /** Já registra o pagamento/recebimento na criação (ex.: despesa paga na hora). */
  quitar: z
    .object({ data, conta_bancaria_id: z.number().int().positive(), forma: z.enum(['pix', 'boleto', 'transferencia', 'dinheiro', 'cartao_credito', 'cartao_debito', 'cheque', 'outro']) })
    .nullish(),
});

const esquemaBaixa = z
  .object({
    data,
    valor_centavos: z.number().int().positive('Informe o valor'),
    juros_centavos: centavos.default(0),
    desconto_centavos: centavos.default(0),
    conta_bancaria_id: z.number().int().positive('Escolha a conta'),
    forma: z.enum(['pix', 'boleto', 'transferencia', 'dinheiro', 'cartao_credito', 'cartao_debito', 'cheque', 'outro']),
    observacao: txt(500),
  })
  .strict();

const avancar = (iso: string, intervalo: string, n: number) =>
  intervalo === 'semanal' ? somarDias(iso, 7 * n) : intervalo === 'quinzenal' ? somarDias(iso, 15 * n) : intervalo === 'anual' ? somarMeses(iso, 12 * n) : somarMeses(iso, n);

const SQL_LANC = `
  SELECT l.*, cl.nome AS cliente_nome, f.nome AS fornecedor_nome, fu.nome AS funcionario_nome, pc.codigo AS categoria_codigo, pc.nome AS categoria_nome,
         cc.nome AS centro_nome, cb.nome AS conta_nome, CASE WHEN p.id IS NULL THEN NULL ELSE printf('%04d/%d', p.seq, p.ano) END AS pedido_numero
  FROM v_lancamentos l
  LEFT JOIN clientes cl ON cl.id = l.cliente_id
  LEFT JOIN fornecedores f ON f.id = l.fornecedor_id
  LEFT JOIN funcionarios fu ON fu.id = l.funcionario_id
  LEFT JOIN plano_contas pc ON pc.id = l.categoria_id
  LEFT JOIN centros_custo cc ON cc.id = l.centro_custo_id
  LEFT JOIN contas_bancarias cb ON cb.id = l.conta_bancaria_id
  LEFT JOIN pedidos p ON p.id = l.pedido_id`;

async function validarVinculos(db: D1Database, d: z.infer<typeof esquemaLancamento>) {
  const cat = await db.prepare('SELECT tipo FROM plano_contas WHERE id = ?').bind(d.categoria_id).first<{ tipo: string }>();
  if (!cat) throw new ErroNegocio(400, 'Categoria não encontrada.');
  if ((d.tipo === 'receber') !== (cat.tipo === 'receita'))
    throw new ErroNegocio(400, d.tipo === 'receber' ? 'Use uma categoria de receita.' : 'Use uma categoria de despesa.');
  if (d.pedido_id && !(await db.prepare('SELECT id FROM pedidos WHERE id = ?').bind(d.pedido_id).first()))
    throw new ErroNegocio(400, 'Pedido não encontrado.');
}

function inserirBaixa(db: D1Database, lancamentoId: number | null, b: z.infer<typeof esquemaBaixa>, usuarioId: number) {
  return db
    .prepare(
      `INSERT INTO baixas (lancamento_id, data, valor_centavos, juros_centavos, desconto_centavos, conta_bancaria_id, forma, observacao, usuario_id)
       VALUES (${lancamentoId ?? '(SELECT MAX(id) FROM lancamentos)'}, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(b.data, b.valor_centavos, b.juros_centavos, b.desconto_centavos, b.conta_bancaria_id, b.forma, b.observacao, usuarioId);
}

const auditar = (c: any, acao: string, entidade: string, id: number | null, antes?: unknown, depois?: unknown) =>
  registrarAuditoria(c.env.DB, c.get('usuario'), c.req.raw, { acao, entidade, entidadeId: id, antes, depois });

export const rotasFinanceiro = new Hono<AppEnv>()
  .route(
    '/contas',
    crud({
      tabela: 'contas_bancarias',
      modulo: 'financeiro',
      schema: esquemaConta,
      busca: ['x.nome', 'x.banco'],
      ordem: 'x.nome COLLATE NOCASE',
      unicos: { nome: 'Já existe uma conta com este nome.' },
    }),
  )
  .route(
    '/categorias',
    crud({
      tabela: 'plano_contas',
      modulo: 'financeiro',
      schema: esquemaCategoria,
      busca: ['x.codigo', 'x.nome'],
      ordem: 'x.codigo',
      filtros: { tipo: 'x.tipo', grupo: 'x.grupo' },
      unicos: { codigo: 'Já existe uma categoria com este código.' },
    }),
  )
  .route(
    '/centros',
    crud({
      tabela: 'centros_custo',
      modulo: 'financeiro',
      schema: esquemaCentro,
      busca: ['x.nome'],
      ordem: 'x.nome COLLATE NOCASE',
      unicos: { nome: 'Já existe um centro de custo com este nome.' },
    }),
  )
  .route('/', rotasMovimento());

function rotasMovimento() {
  return new Hono<AppEnv>()
    .use(exigirPermissao('financeiro'))

    /** Painel: saldos e totais a pagar/receber por prazo. */
    .get('/resumo', async (c) => {
      const db = c.env.DB;
      const hoje = hojeBR();
      await sincronizarFolha(db, hoje.slice(0, 7));
      const em7 = somarDias(hoje, 7);
      const em30 = somarDias(hoje, 30);
      const [contas, totais] = await Promise.all([
        db.prepare(`${SQL_SALDOS} WHERE c.ativo = 1 ORDER BY c.nome`).bind(hoje).all(),
        db
          .prepare(
            `SELECT tipo,
               SUM(CASE WHEN vencimento < ?1 THEN saldo_centavos ELSE 0 END) AS vencido,
               COUNT(CASE WHEN vencimento < ?1 THEN 1 END) AS qtd_vencido,
               SUM(CASE WHEN vencimento = ?1 THEN saldo_centavos ELSE 0 END) AS hoje,
               SUM(CASE WHEN vencimento > ?1 AND vencimento <= ?2 THEN saldo_centavos ELSE 0 END) AS prox7,
               SUM(CASE WHEN vencimento > ?1 AND vencimento <= ?3 THEN saldo_centavos ELSE 0 END) AS prox30,
               SUM(CASE WHEN vencimento IS NULL THEN saldo_centavos ELSE 0 END) AS sem_data,
               SUM(saldo_centavos) AS aberto
             FROM v_lancamentos WHERE situacao IN ('aberto', 'parcial') GROUP BY tipo`,
          )
          .bind(hoje, em7, em30)
          .all<any>(),
      ]);
      const por = Object.fromEntries(totais.results.map((t) => [t.tipo, t]));
      return c.json({ hoje, contas: contas.results, receber: por.receber ?? {}, pagar: por.pagar ?? {} });
    })

    /** Fluxo de caixa: realizado (baixas) até hoje e previsto (títulos em aberto) adiante. */
    .get('/fluxo', async (c) => {
      const q = z
        .object({ de: data.optional(), ate: data.optional(), agrupar: z.enum(['dia', 'semana', 'mes']).default('dia') })
        .parse(c.req.query());
      const hoje = hojeBR();
      const de = q.de ?? somarDias(hoje, -15);
      const ate = q.ate ?? somarDias(hoje, 45);
      const db = c.env.DB;
      const saldoInicial = await db
        .prepare(`SELECT COALESCE(SUM(saldo_centavos), 0) AS s FROM (${SQL_SALDOS} WHERE c.ativo = 1)`)
        .bind(somarDias(de, -1))
        .first<{ s: number }>();
      const [realizado, previsto, transf] = await Promise.all([
        db
          .prepare(
            `SELECT b.data AS dia, l.tipo, SUM(b.valor_centavos + b.juros_centavos - b.desconto_centavos) AS valor
             FROM baixas b JOIN lancamentos l ON l.id = b.lancamento_id JOIN contas_bancarias cb ON cb.id = b.conta_bancaria_id
             WHERE b.estornado = 0 AND cb.ativo = 1 AND b.data BETWEEN ? AND ? GROUP BY b.data, l.tipo`,
          )
          .bind(de, ate)
          .all<{ dia: string; tipo: string; valor: number }>(),
        // Em aberto: vencidos entram como previstos para hoje (ainda precisam ser pagos/recebidos).
        db
          .prepare(
            `SELECT CASE WHEN vencimento < ?3 THEN ?3 ELSE vencimento END AS dia, tipo, SUM(saldo_centavos) AS valor
             FROM v_lancamentos WHERE situacao IN ('aberto', 'parcial') AND vencimento IS NOT NULL AND vencimento <= ?2
               AND (CASE WHEN vencimento < ?3 THEN ?3 ELSE vencimento END) >= ?1
             GROUP BY 1, tipo`,
          )
          .bind(de, ate, hoje)
          .all<{ dia: string; tipo: string; valor: number }>(),
        Promise.resolve(null),
      ]);
      void transf;
      const chave = (dia: string) => {
        if (q.agrupar === 'mes') return dia.slice(0, 7);
        if (q.agrupar === 'semana') {
          const d = new Date(dia + 'T12:00:00Z');
          d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); // segunda-feira
          return d.toISOString().slice(0, 10);
        }
        return dia;
      };
      const mapa = new Map<string, { periodo: string; entradas: number; saidas: number; entradas_previstas: number; saidas_previstas: number }>();
      const linha = (p: string) => {
        if (!mapa.has(p)) mapa.set(p, { periodo: p, entradas: 0, saidas: 0, entradas_previstas: 0, saidas_previstas: 0 });
        return mapa.get(p)!;
      };
      for (let d = de; d <= ate; d = somarDias(d, 1)) linha(chave(d));
      for (const r of realizado.results) {
        const l = linha(chave(r.dia));
        if (r.tipo === 'receber') l.entradas += r.valor;
        else l.saidas += r.valor;
      }
      for (const r of previsto.results) {
        const l = linha(chave(r.dia));
        if (r.tipo === 'receber') l.entradas_previstas += r.valor;
        else l.saidas_previstas += r.valor;
      }
      let saldo = saldoInicial?.s ?? 0;
      const periodos = [...mapa.values()]
        .sort((a, b) => a.periodo.localeCompare(b.periodo))
        .map((p) => {
          saldo += p.entradas - p.saidas + p.entradas_previstas - p.saidas_previstas;
          return { ...p, saldo };
        });
      return c.json({ de, ate, hoje, saldo_inicial: saldoInicial?.s ?? 0, periodos });
    })

    .get('/lancamentos', async (c) => {
      await sincronizarFolha(c.env.DB, hojeBR().slice(0, 7));
      const q = z
        .object({
          tipo: z.enum(['receber', 'pagar', 'todos']).default('todos'),
          situacao: z.enum(['abertos', 'vencidos', 'pagos', 'cancelados', 'todos']).default('abertos'),
          de: data.optional(),
          ate: data.optional(),
          busca: z.string().trim().max(100).optional(),
          categoria_id: z.coerce.number().int().optional(),
          pedido_id: z.coerce.number().int().optional(),
        })
        .parse(c.req.query());
      const hoje = hojeBR();
      const where = q.tipo === 'todos' ? ['1 = 1'] : ['l.tipo = ?'];
      const binds: unknown[] = q.tipo === 'todos' ? [] : [q.tipo];
      if (q.situacao === 'abertos') where.push("l.situacao IN ('aberto', 'parcial')");
      if (q.situacao === 'vencidos') {
        where.push("l.situacao IN ('aberto', 'parcial') AND l.vencimento < ?");
        binds.push(hoje);
      }
      if (q.situacao === 'pagos') where.push("l.situacao = 'pago'");
      if (q.situacao === 'cancelados') where.push("l.situacao = 'cancelado'");
      const campoData = q.situacao === 'pagos' ? 'l.ultima_baixa' : 'l.vencimento';
      if (q.de) {
        where.push(`${campoData} >= ?`);
        binds.push(q.de);
      }
      if (q.ate) {
        where.push(`${campoData} <= ?`);
        binds.push(q.ate);
      }
      if (q.busca) {
        const t = `%${q.busca.replace(/[%_]/g, '')}%`;
        where.push('(l.descricao LIKE ? OR cl.nome LIKE ? OR f.nome LIKE ? OR fu.nome LIKE ? OR l.documento LIKE ?)');
        binds.push(t, t, t, t, t);
      }
      if (q.categoria_id) {
        where.push('l.categoria_id = ?');
        binds.push(q.categoria_id);
      }
      if (q.pedido_id) {
        where.push('l.pedido_id = ?');
        binds.push(q.pedido_id);
      }
      const ordem = q.situacao === 'pagos' ? 'l.ultima_baixa DESC' : 'l.vencimento IS NULL, l.vencimento, l.id';
      const { results } = await c.env.DB.prepare(`${SQL_LANC} WHERE ${where.join(' AND ')} ORDER BY ${ordem} LIMIT 1000`)
        .bind(...binds)
        .all<any>();
      return c.json({
        hoje,
        lancamentos: results,
        total_valor: results.reduce((s, r) => s + r.valor_centavos, 0),
        total_saldo: results.reduce((s, r) => s + (r.situacao === 'cancelado' ? 0 : r.saldo_centavos), 0),
      });
    })

    .get('/lancamentos/:id{[0-9]+}', async (c) => {
      const id = Number(c.req.param('id'));
      const l = await c.env.DB.prepare(`${SQL_LANC} WHERE l.id = ?`).bind(id).first();
      if (!l) throw new ErroNegocio(404, 'Lançamento não encontrado.');
      const { results: baixas } = await c.env.DB.prepare(
        `SELECT b.*, cb.nome AS conta_nome, u.nome AS usuario_nome FROM baixas b
         JOIN contas_bancarias cb ON cb.id = b.conta_bancaria_id LEFT JOIN usuarios u ON u.id = b.usuario_id
         WHERE b.lancamento_id = ? ORDER BY b.data, b.id`,
      )
        .bind(id)
        .all();
      return c.json({ ...l, baixas });
    })

    .post('/lancamentos', async (c) => {
      const d = esquemaNovoLancamento.parse(await c.req.json());
      const db = c.env.DB;
      await validarVinculos(db, d);
      const { repeticao, quitar, ...base } = d;
      const vezes = repeticao?.vezes ?? 1;
      if (quitar && vezes > 1) throw new ErroNegocio(400, 'Para lançamentos parcelados, registre o pagamento de cada parcela.');
      const grupo = vezes > 1 ? crypto.randomUUID() : null;
      const valores: number[] = [];
      if (repeticao?.modo === 'parcelar') {
        const parte = Math.floor(base.valor_centavos / vezes);
        for (let i = 0; i < vezes; i++) valores.push(i === vezes - 1 ? base.valor_centavos - parte * (vezes - 1) : parte);
        if (parte <= 0) throw new ErroNegocio(400, 'Valor pequeno demais para o número de parcelas.');
      } else for (let i = 0; i < vezes; i++) valores.push(base.valor_centavos);

      const ops: D1PreparedStatement[] = valores.map((v, i) =>
        db
          .prepare(
            `INSERT INTO lancamentos (tipo, descricao, cliente_id, fornecedor_id, pedido_id, categoria_id, centro_custo_id, conta_bancaria_id,
               valor_centavos, vencimento, competencia, documento, observacoes, parcela, grupo)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            base.tipo,
            base.descricao,
            base.tipo === 'receber' ? base.cliente_id : null,
            base.tipo === 'pagar' ? base.fornecedor_id : null,
            base.pedido_id,
            base.categoria_id,
            base.centro_custo_id,
            base.conta_bancaria_id,
            v,
            avancar(base.vencimento, repeticao?.intervalo ?? 'mensal', i),
            // Parcelado: a despesa/receita aconteceu uma vez (competência única). Recorrente: cada mês.
            repeticao?.modo === 'parcelar' ? (base.competencia ?? base.vencimento) : i === 0 ? (base.competencia ?? base.vencimento) : avancar(base.vencimento, repeticao!.intervalo, i),
            base.documento,
            base.observacoes,
            vezes > 1 ? `${i + 1}/${vezes}` : null,
            grupo,
          ),
      );
      if (quitar) {
        ops.push(
          inserirBaixa(db, null, { ...quitar, valor_centavos: base.valor_centavos, juros_centavos: 0, desconto_centavos: 0, observacao: null }, c.get('usuario').id),
        );
      }
      ops.push(auditar(c, 'criar', 'lancamentos', null, undefined, d));
      await db.batch(ops);
      return c.json({ ok: true, criados: vezes }, 201);
    })

    .put('/lancamentos/:id{[0-9]+}', async (c) => {
      const id = Number(c.req.param('id'));
      const db = c.env.DB;
      const antes = await db.prepare('SELECT * FROM v_lancamentos WHERE id = ?').bind(id).first<any>();
      if (!antes) throw new ErroNegocio(404, 'Lançamento não encontrado.');
      if (antes.cancelado) throw new ErroNegocio(400, 'Lançamento cancelado não pode ser alterado.');
      const d = esquemaLancamento.parse(await c.req.json());
      if (d.tipo !== antes.tipo) throw new ErroNegocio(400, 'Não é possível trocar o tipo do lançamento.');
      await validarVinculos(db, d);
      if (d.valor_centavos < antes.pago_centavos) throw new ErroNegocio(400, 'O valor não pode ser menor que o já pago/recebido.');
      if (antes.parcela_pedido_id && d.valor_centavos !== antes.valor_centavos)
        throw new ErroNegocio(400, 'O valor de uma parcela de pedido não pode ser alterado aqui.');
      await db.batch([
        db
          .prepare(
            `UPDATE lancamentos SET descricao = ?, cliente_id = ?, fornecedor_id = ?, pedido_id = ?, categoria_id = ?, centro_custo_id = ?,
               conta_bancaria_id = ?, valor_centavos = ?, vencimento = ?, competencia = ?, documento = ?, observacoes = ?, atualizado_em = ${AGORA},
               origem_pessoal = CASE WHEN origem_pessoal = 'automatico' AND valor_centavos <> ? THEN 'manual' ELSE origem_pessoal END
             WHERE id = ?`,
          )
          .bind(
            d.descricao,
            d.tipo === 'receber' ? d.cliente_id : null,
            d.tipo === 'pagar' ? d.fornecedor_id : null,
            antes.parcela_pedido_id ? antes.pedido_id : d.pedido_id,
            d.categoria_id,
            d.centro_custo_id,
            d.conta_bancaria_id,
            d.valor_centavos,
            d.vencimento,
            d.competencia ?? antes.competencia,
            d.documento,
            d.observacoes,
            d.valor_centavos,
            id,
          ),
        ...(antes.parcela_pedido_id ? [db.prepare('UPDATE pedido_parcelas SET vencimento = ? WHERE id = ?').bind(d.vencimento, antes.parcela_pedido_id)] : []),
        auditar(c, 'alterar', 'lancamentos', id, antes, d),
      ]);
      // Vale alterado: o salário automático do mês recalcula.
      if (antes.natureza_pessoal === 'adiantamento') {
        await sincronizarFolha(db, antes.competencia.slice(0, 7), true);
        if (d.competencia && d.competencia.slice(0, 7) !== antes.competencia.slice(0, 7)) await sincronizarFolha(db, d.competencia.slice(0, 7), true);
      }
      return c.json({ ok: true });
    })

    .post('/lancamentos/:id{[0-9]+}/cancelar', async (c) => {
      const id = Number(c.req.param('id'));
      const { motivo } = z.object({ motivo: z.string().trim().min(3, 'Informe o motivo').max(500) }).parse(await c.req.json());
      const db = c.env.DB;
      const l = await db.prepare('SELECT * FROM v_lancamentos WHERE id = ?').bind(id).first<any>();
      if (!l) throw new ErroNegocio(404, 'Lançamento não encontrado.');
      if (l.pago_centavos > 0) throw new ErroNegocio(400, 'Estorne os pagamentos/recebimentos antes de cancelar.');
      if (l.cancelado) throw new ErroNegocio(400, 'Já está cancelado.');
      await db.batch([
        // Conta automática cancelada à mão não volta sozinha.
        db
          .prepare(
            `UPDATE lancamentos SET cancelado = 1, motivo_cancelamento = ?, atualizado_em = ${AGORA},
               origem_pessoal = CASE WHEN origem_pessoal = 'automatico' THEN 'manual' ELSE origem_pessoal END WHERE id = ?`,
          )
          .bind(motivo, id),
        auditar(c, 'cancelar', 'lancamentos', id, { cancelado: 0 }, { cancelado: 1, motivo }),
      ]);
      if (l.natureza_pessoal === 'adiantamento') await sincronizarFolha(db, l.competencia.slice(0, 7), true);
      return c.json({ ok: true });
    })

    .post('/lancamentos/:id{[0-9]+}/baixas', async (c) => {
      const id = Number(c.req.param('id'));
      const b = esquemaBaixa.parse(await c.req.json());
      const db = c.env.DB;
      const l = await db.prepare('SELECT * FROM v_lancamentos WHERE id = ?').bind(id).first<any>();
      if (!l) throw new ErroNegocio(404, 'Lançamento não encontrado.');
      if (l.cancelado) throw new ErroNegocio(400, 'Lançamento cancelado.');
      if (b.valor_centavos > l.saldo_centavos)
        throw new ErroNegocio(400, `O valor é maior que o saldo em aberto (${(l.saldo_centavos / 100).toFixed(2).replace('.', ',')}). Use o campo de juros para acréscimos.`);
      if (b.desconto_centavos > b.valor_centavos + b.juros_centavos) throw new ErroNegocio(400, 'Desconto maior que o valor.');
      const conta = await db.prepare('SELECT ativo FROM contas_bancarias WHERE id = ?').bind(b.conta_bancaria_id).first<{ ativo: number }>();
      if (!conta?.ativo) throw new ErroNegocio(400, 'Conta bancária inválida ou inativa.');
      await db.batch([inserirBaixa(db, id, b, c.get('usuario').id), auditar(c, l.tipo === 'receber' ? 'receber' : 'pagar', 'lancamentos', id, undefined, b)]);
      return c.json({ ok: true }, 201);
    })

    .post('/baixas/:id{[0-9]+}/estornar', async (c) => {
      const id = Number(c.req.param('id'));
      const { motivo } = z.object({ motivo: z.string().trim().min(3, 'Informe o motivo').max(500) }).parse(await c.req.json());
      const db = c.env.DB;
      const b = await db.prepare('SELECT * FROM baixas WHERE id = ?').bind(id).first<any>();
      if (!b) throw new ErroNegocio(404, 'Baixa não encontrada.');
      if (b.estornado) throw new ErroNegocio(400, 'Já estornada.');
      await db.batch([
        db.prepare('UPDATE baixas SET estornado = 1, motivo_estorno = ? WHERE id = ?').bind(motivo, id),
        auditar(c, 'estornar_baixa', 'lancamentos', b.lancamento_id, b, { estornado: 1, motivo }),
      ]);
      return c.json({ ok: true });
    })

    .patch('/movimentos/conciliar', async (c) => {
      const d = z
        .object({ origem: z.enum(['baixa', 'transf_origem', 'transf_destino']), id: z.number().int().positive(), conciliado: z.boolean() })
        .parse(await c.req.json());
      const db = c.env.DB;
      const sql =
        d.origem === 'baixa'
          ? 'UPDATE baixas SET conciliado = ? WHERE id = ?'
          : d.origem === 'transf_origem'
            ? 'UPDATE transferencias SET conciliado_origem = ? WHERE id = ?'
            : 'UPDATE transferencias SET conciliado_destino = ? WHERE id = ?';
      await db.prepare(sql).bind(d.conciliado ? 1 : 0, d.id).run();
      return c.json({ ok: true });
    })

    /** Extrato de uma conta com saldo acumulado. */
    .get('/extrato', async (c) => {
      const q = z.object({ conta_id: z.coerce.number().int().positive(), de: data.optional(), ate: data.optional() }).parse(c.req.query());
      const hoje = hojeBR();
      const de = q.de ?? somarDias(hoje, -30);
      const ate = q.ate ?? hoje;
      const db = c.env.DB;
      const conta = await db.prepare('SELECT * FROM contas_bancarias WHERE id = ?').bind(q.conta_id).first();
      if (!conta) throw new ErroNegocio(404, 'Conta não encontrada.');
      const anterior = await db.prepare(`${SQL_SALDOS} WHERE c.id = ?2`).bind(somarDias(de, -1), q.conta_id).first<{ saldo_centavos: number }>();
      const { results } = await db
        .prepare(
          `SELECT 'baixa' AS origem, b.id, b.data, b.conciliado, b.forma,
                  CASE WHEN l.tipo = 'receber' THEN 1 ELSE -1 END * (b.valor_centavos + b.juros_centavos - b.desconto_centavos) AS valor,
                  l.descricao || COALESCE(' · ' || cl.nome, ' · ' || f.nome, '') AS descricao, l.id AS lancamento_id
           FROM baixas b JOIN lancamentos l ON l.id = b.lancamento_id
           LEFT JOIN clientes cl ON cl.id = l.cliente_id LEFT JOIN fornecedores f ON f.id = l.fornecedor_id
           WHERE b.conta_bancaria_id = ?1 AND b.estornado = 0 AND b.data BETWEEN ?2 AND ?3
           UNION ALL
           SELECT 'transf_origem', t.id, t.data, t.conciliado_origem, 'transferencia', -t.valor_centavos,
                  'Transferência para ' || cd.nome || COALESCE(' · ' || t.descricao, ''), NULL
           FROM transferencias t JOIN contas_bancarias cd ON cd.id = t.destino_id
           WHERE t.origem_id = ?1 AND t.estornado = 0 AND t.data BETWEEN ?2 AND ?3
           UNION ALL
           SELECT 'transf_destino', t.id, t.data, t.conciliado_destino, 'transferencia', t.valor_centavos,
                  'Transferência de ' || co.nome || COALESCE(' · ' || t.descricao, ''), NULL
           FROM transferencias t JOIN contas_bancarias co ON co.id = t.origem_id
           WHERE t.destino_id = ?1 AND t.estornado = 0 AND t.data BETWEEN ?2 AND ?3
           ORDER BY 3, 2`,
        )
        .bind(q.conta_id, de, ate)
        .all<any>();
      let saldo = anterior?.saldo_centavos ?? 0;
      const movimentos = results.map((m) => ({ ...m, saldo: (saldo += m.valor) }));
      return c.json({ conta, de, ate, saldo_anterior: anterior?.saldo_centavos ?? 0, saldo_final: saldo, movimentos });
    })

    .post('/transferencias', async (c) => {
      const d = z
        .object({ data, origem_id: z.number().int().positive(), destino_id: z.number().int().positive(), valor_centavos: z.number().int().positive(), descricao: txt(200) })
        .strict()
        .refine((v) => v.origem_id !== v.destino_id, 'Origem e destino devem ser diferentes')
        .parse(await c.req.json());
      const db = c.env.DB;
      const r = await db
        .prepare('INSERT INTO transferencias (data, origem_id, destino_id, valor_centavos, descricao, usuario_id) VALUES (?, ?, ?, ?, ?, ?) RETURNING id')
        .bind(d.data, d.origem_id, d.destino_id, d.valor_centavos, d.descricao, c.get('usuario').id)
        .first<{ id: number }>();
      await auditar(c, 'criar', 'transferencias', r!.id, undefined, d).run();
      return c.json({ ok: true }, 201);
    })

    .post('/transferencias/:id{[0-9]+}/estornar', async (c) => {
      const id = Number(c.req.param('id'));
      const db = c.env.DB;
      const t = await db.prepare('SELECT * FROM transferencias WHERE id = ?').bind(id).first<any>();
      if (!t || t.estornado) throw new ErroNegocio(404, 'Transferência não encontrada ou já estornada.');
      await db.batch([db.prepare('UPDATE transferencias SET estornado = 1 WHERE id = ?').bind(id), auditar(c, 'estornar', 'transferencias', id, t)]);
      return c.json({ ok: true });
    });
}
