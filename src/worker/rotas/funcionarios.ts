import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../tipos';
import { exigirPermissao } from '../autenticacao';
import { registrarAuditoria } from '../auditoria';
import { ErroNegocio } from '../lib/crud';
import { cpfValido } from '../lib/documentos';
import { hojeBR } from '../lib/datas';
import { categoriasPessoal as categorias, rotuloCompetencia, sincronizarFolha, vencimentoGuias, vencimentoSalario } from '../lib/folha';

/**
 * Funcionários: cadastro simples, vales e outros pagamentos. O salário de cada mês nasce sozinho (lib/folha.ts)
 * e o PDF de recibos do contador corrige salários e guias. Cada valor vira conta a pagar na categoria do setor
 * (4.01 produção, 5.01 administrativo; benefícios em 5.03), com a competência no mês, para entrar na DRE no mês certo.
 */

const AGORA = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida');
const mes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mês inválido');
const centavos = z.number().int().min(0).max(10_000_000_000);
const txt = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);

export const NATUREZAS: Record<string, string> = {
  adiantamento: 'Adiantamento',
  salario: 'Salário',
  fgts: 'FGTS',
  inss: 'INSS',
  decimo_terceiro: '13º salário',
  ferias: 'Férias',
  rescisao: 'Rescisão',
  beneficio: 'Benefício (VT, VR, plano)',
  bonus: 'Bônus / prêmio',
  outro: 'Outro pagamento',
};

const esquemaFuncionario = z
  .object({
    nome: z.string().trim().min(2, 'Informe o nome').max(120),
    cpf: z
      .string()
      .nullish()
      .transform((v) => (v ? v.replace(/\D/g, '') : null))
      .refine((v) => !v || cpfValido(v), 'CPF inválido'),
    funcao: txt(80),
    setor: z.enum(['producao', 'administrativo']),
    salario_centavos: centavos,
    dia_pagamento: z.number().int().min(1).max(31).nullish().transform((v) => v ?? null),
    admissao: data.nullish().transform((v) => v || null),
    pix: txt(120),
    telefone: txt(30),
    observacoes: txt(1000),
    ativo: z.boolean().optional(),
  })
  .strict();

const SQL_PAGAMENTOS = `
  SELECT v.id, v.descricao, v.natureza_pessoal, v.valor_centavos, v.pago_centavos, v.saldo_centavos, v.vencimento, v.competencia,
         v.situacao, v.cancelado, v.folha_id, v.observacoes, v.ultima_baixa
  FROM v_lancamentos v`;

export const rotasFuncionarios = new Hono<AppEnv>()
  .use(exigirPermissao('financeiro'))

  .get('/', async (c) => {
    const situacao = c.req.query('situacao') ?? 'ativos';
    const mesAtual = hojeBR().slice(0, 7);
    await sincronizarFolha(c.env.DB, mesAtual);
    const { results } = await c.env.DB.prepare(
      `SELECT f.*,
         (SELECT COALESCE(SUM(v.saldo_centavos), 0) FROM v_lancamentos v WHERE v.funcionario_id = f.id AND v.natureza_pessoal = 'adiantamento' AND v.cancelado = 0 AND v.saldo_centavos > 0) AS adiantamentos_abertos_centavos,
         (SELECT COALESCE(SUM(v.valor_centavos), 0) FROM v_lancamentos v WHERE v.funcionario_id = f.id AND v.natureza_pessoal = 'adiantamento' AND v.cancelado = 0 AND substr(v.competencia, 1, 7) = ?1) AS adiantamentos_mes_centavos,
         (SELECT v.saldo_centavos FROM v_lancamentos v WHERE v.funcionario_id = f.id AND v.natureza_pessoal = 'salario' AND v.cancelado = 0
            AND substr(v.competencia, 1, 7) = ?1 ORDER BY v.id DESC LIMIT 1) AS salario_mes_centavos,
         (SELECT v.vencimento FROM v_lancamentos v WHERE v.funcionario_id = f.id AND v.natureza_pessoal = 'salario' AND v.cancelado = 0
            AND substr(v.competencia, 1, 7) = ?1 ORDER BY v.id DESC LIMIT 1) AS salario_mes_vencimento
       FROM funcionarios f
       ${situacao === 'todos' ? '' : `WHERE f.ativo = ${situacao === 'inativos' ? 0 : 1}`}
       ORDER BY f.nome`,
    )
      .bind(mesAtual)
      .all();
    return c.json(results);
  })

  .get('/:id{[0-9]+}', async (c) => {
    const id = Number(c.req.param('id'));
    const db = c.env.DB;
    const f = await db.prepare('SELECT * FROM funcionarios WHERE id = ?').bind(id).first();
    if (!f) throw new ErroNegocio(404, 'Funcionário não encontrado.');
    const { results } = await db.prepare(`${SQL_PAGAMENTOS} WHERE v.funcionario_id = ? ORDER BY v.vencimento DESC, v.id DESC LIMIT 200`).bind(id).all();
    return c.json({ ...f, pagamentos: results });
  })

  .post('/', async (c) => {
    const d = esquemaFuncionario.parse(await c.req.json());
    const db = c.env.DB;
    if (d.cpf && (await db.prepare('SELECT id FROM funcionarios WHERE cpf = ?').bind(d.cpf).first())) throw new ErroNegocio(409, 'Já existe um funcionário com este CPF.');
    const novo = await db
      .prepare(
        `INSERT INTO funcionarios (nome, cpf, funcao, setor, salario_centavos, dia_pagamento, admissao, pix, telefone, observacoes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
      )
      .bind(d.nome, d.cpf, d.funcao, d.setor, d.salario_centavos, d.dia_pagamento, d.admissao, d.pix, d.telefone, d.observacoes)
      .first<{ id: number }>();
    await registrarAuditoria(db, c.get('usuario'), c.req.raw, { acao: 'criar', entidade: 'funcionarios', entidadeId: novo!.id, depois: novo }).run();
    await sincronizarFolha(db, hojeBR().slice(0, 7), true);
    return c.json(novo, 201);
  })

  .put('/:id{[0-9]+}', async (c) => {
    const id = Number(c.req.param('id'));
    const d = esquemaFuncionario.parse(await c.req.json());
    const db = c.env.DB;
    const antes = await db.prepare('SELECT * FROM funcionarios WHERE id = ?').bind(id).first<{ ativo: number }>();
    if (!antes) throw new ErroNegocio(404, 'Funcionário não encontrado.');
    if (d.cpf && (await db.prepare('SELECT id FROM funcionarios WHERE cpf = ? AND id <> ?').bind(d.cpf, id).first())) throw new ErroNegocio(409, 'Já existe um funcionário com este CPF.');
    const ativo = d.ativo === undefined ? antes.ativo : d.ativo ? 1 : 0;
    const [, depois] = await db.batch([
      db
        .prepare(
          `UPDATE funcionarios SET nome = ?, cpf = ?, funcao = ?, setor = ?, salario_centavos = ?, dia_pagamento = ?, admissao = ?, pix = ?, telefone = ?, observacoes = ?, ativo = ?, atualizado_em = ${AGORA} WHERE id = ?`,
        )
        .bind(d.nome, d.cpf, d.funcao, d.setor, d.salario_centavos, d.dia_pagamento, d.admissao, d.pix, d.telefone, d.observacoes, ativo, id),
      db.prepare('SELECT * FROM funcionarios WHERE id = ?').bind(id),
    ]);
    await registrarAuditoria(db, c.get('usuario'), c.req.raw, { acao: 'alterar', entidade: 'funcionarios', entidadeId: id, antes, depois: depois.results[0] }).run();
    await sincronizarFolha(db, hojeBR().slice(0, 7), true);
    return c.json(depois.results[0]);
  })

  /** O que acontece se excluir o funcionário: contas em aberto que somem e pagamentos que ficam. */
  .get('/:id{[0-9]+}/exclusao', async (c) => {
    const id = Number(c.req.param('id'));
    const db = c.env.DB;
    const f = await db.prepare('SELECT id, nome FROM funcionarios WHERE id = ?').bind(id).first();
    if (!f) throw new ErroNegocio(404, 'Funcionário não encontrado.');
    const { results } = await db
      .prepare(`${SQL_PAGAMENTOS} WHERE v.funcionario_id = ? AND v.cancelado = 0 ORDER BY v.vencimento`)
      .bind(id)
      .all<{ pago_centavos: number; saldo_centavos: number }>();
    return c.json({
      funcionario: f,
      abertos: results.filter((l) => l.pago_centavos === 0),
      pagos: results.filter((l) => l.pago_centavos > 0),
    });
  })

  /**
   * Exclui o funcionário. As contas dele ainda sem pagamento são apagadas (salário automático, vales a pagar, etc.).
   * O que já foi pago (inteiro ou em parte) continua no financeiro e na DRE, só sem o vínculo com o funcionário.
   * Cópia completa fica na auditoria.
   */
  .delete('/:id{[0-9]+}', async (c) => {
    const id = Number(c.req.param('id'));
    const db = c.env.DB;
    const f = await db.prepare('SELECT * FROM funcionarios WHERE id = ?').bind(id).first<{ nome: string }>();
    if (!f) throw new ErroNegocio(404, 'Funcionário não encontrado.');
    const [lancs, itens] = await db.batch([
      db
        .prepare(
          `SELECT l.*, (SELECT COUNT(*) FROM baixas b WHERE b.lancamento_id = l.id) AS n_baixas,
             (SELECT COALESCE(SUM(b.valor_centavos), 0) FROM baixas b WHERE b.lancamento_id = l.id AND b.estornado = 0) AS pago
           FROM lancamentos l WHERE l.funcionario_id = ?`,
        )
        .bind(id),
      db.prepare('SELECT * FROM folha_itens WHERE funcionario_id = ?').bind(id),
    ]);
    const todos = lancs.results as { id: number; n_baixas: number; pago: number; cancelado: number; descricao: string }[];
    const apagar = todos.filter((l) => l.n_baixas === 0).map((l) => l.id);
    const cancelar = todos.filter((l) => l.n_baixas > 0 && l.pago === 0 && !l.cancelado).map((l) => l.id);
    const lista = (ids: number[]) => ids.map(() => '?').join(',');
    const ops: D1PreparedStatement[] = [
      registrarAuditoria(db, c.get('usuario'), c.req.raw, {
        acao: 'excluir',
        entidade: 'funcionarios',
        entidadeId: id,
        antes: { funcionario: f, lancamentos: todos, folha_itens: itens.results },
      }),
    ];
    if (cancelar.length)
      ops.push(
        db
          .prepare(`UPDATE lancamentos SET cancelado = 1, motivo_cancelamento = 'Funcionário excluído', atualizado_em = ${AGORA} WHERE id IN (${lista(cancelar)})`)
          .bind(...cancelar),
      );
    if (apagar.length) ops.push(db.prepare(`DELETE FROM lancamentos WHERE id IN (${lista(apagar)})`).bind(...apagar));
    // O que fica (pago ou com histórico de baixas) mantém o nome na descrição, sem o vínculo.
    ops.push(
      db.prepare(`UPDATE lancamentos SET funcionario_id = NULL, atualizado_em = ${AGORA} WHERE funcionario_id = ?`).bind(id),
      db.prepare('DELETE FROM folha_itens WHERE funcionario_id = ?').bind(id),
      db.prepare('DELETE FROM funcionarios WHERE id = ?').bind(id),
    );
    await db.batch(ops);
    return c.json({ ok: true, apagados: apagar.length, mantidos: todos.length - apagar.length });
  })

  /** Adiantamento (vale) ou outro pagamento avulso ao funcionário: vira conta a pagar. */
  .post('/:id{[0-9]+}/pagamentos', async (c) => {
    const id = Number(c.req.param('id'));
    const d = z
      .object({
        natureza: z.enum(['adiantamento', 'decimo_terceiro', 'ferias', 'rescisao', 'beneficio', 'bonus', 'outro']),
        valor_centavos: z.number().int().positive('Informe o valor').max(10_000_000_000),
        vencimento: data,
        /** Mês da folha em que entra (e da DRE). */
        competencia: mes,
        descricao: txt(200),
        /** Já pago na hora: registra a baixa junto. */
        quitar: z.object({ data, conta_bancaria_id: z.number().int().positive(), forma: z.enum(['pix', 'transferencia', 'dinheiro', 'outro']) }).nullish(),
      })
      .strict()
      .parse(await c.req.json());
    const db = c.env.DB;
    const f = await db.prepare('SELECT * FROM funcionarios WHERE id = ?').bind(id).first<{ nome: string; setor: 'producao' | 'administrativo'; ativo: number }>();
    if (!f) throw new ErroNegocio(404, 'Funcionário não encontrado.');
    const cat = await categorias(db);
    const categoria = d.natureza === 'beneficio' ? cat.beneficio : cat[f.setor];
    const [a, m] = d.competencia.split('-');
    const descricao = d.descricao || `${NATUREZAS[d.natureza]} · ${f.nome}${d.natureza === 'adiantamento' ? ` · ${m}/${a}` : ''}`;
    const u = c.get('usuario');
    const ops = [
      db
        .prepare(
          `INSERT INTO lancamentos (tipo, descricao, categoria_id, valor_centavos, vencimento, competencia, funcionario_id, natureza_pessoal)
           VALUES ('pagar', ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(descricao, categoria, d.valor_centavos, d.vencimento, `${d.competencia}-01`, id, d.natureza),
    ];
    if (d.quitar)
      ops.push(
        db
          .prepare(
            `INSERT INTO baixas (lancamento_id, data, valor_centavos, conta_bancaria_id, forma, usuario_id)
             VALUES ((SELECT MAX(id) FROM lancamentos), ?, ?, ?, ?, ?)`,
          )
          .bind(d.quitar.data, d.valor_centavos, d.quitar.conta_bancaria_id, d.quitar.forma, u.id),
      );
    ops.push(registrarAuditoria(db, u, c.req.raw, { acao: 'lancar_pagamento', entidade: 'funcionarios', entidadeId: id, depois: d }));
    await db.batch(ops);
    if (d.natureza === 'adiantamento') await sincronizarFolha(db, d.competencia, true);
    return c.json({ ok: true }, 201);
  })

  /** Troca o vencimento de um pagamento do funcionário ainda em aberto. */
  .patch('/pagamentos/:id{[0-9]+}/vencimento', async (c) => {
    const id = Number(c.req.param('id'));
    const { vencimento } = z.object({ vencimento: data }).strict().parse(await c.req.json());
    const db = c.env.DB;
    const l = await db.prepare('SELECT id, vencimento, situacao, cancelado FROM v_lancamentos WHERE id = ? AND funcionario_id IS NOT NULL').bind(id).first<{ vencimento: string; situacao: string; cancelado: number }>();
    if (!l) throw new ErroNegocio(404, 'Pagamento não encontrado.');
    if (l.cancelado || l.situacao === 'pago') throw new ErroNegocio(400, 'Só dá para mudar o vencimento de pagamentos em aberto.');
    await db.batch([
      db.prepare(`UPDATE lancamentos SET vencimento = ?, atualizado_em = ${AGORA} WHERE id = ?`).bind(vencimento, id),
      registrarAuditoria(db, c.get('usuario'), c.req.raw, { acao: 'alterar_vencimento', entidade: 'lancamentos', entidadeId: id, antes: { vencimento: l.vencimento }, depois: { vencimento } }),
    ]);
    return c.json({ ok: true });
  })


  // ---------- Folha do mês (automática) ----------

  /** O que a folha do mês já tem no contas a pagar: salários, vales e guias. */
  .get('/mes/:competencia', async (c) => {
    const competencia = mes.parse(c.req.param('competencia'));
    const db = c.env.DB;
    await sincronizarFolha(db, competencia);
    const [contas, recibo] = await db.batch([
      db
        .prepare(
          `${SQL_PAGAMENTOS.replace('v.observacoes', 'v.observacoes, v.origem_pessoal, v.funcionario_id')}
           WHERE v.natureza_pessoal IN ('salario', 'fgts', 'inss', 'adiantamento') AND v.cancelado = 0 AND substr(v.competencia, 1, 7) = ?
           ORDER BY v.natureza_pessoal, v.descricao`,
        )
        .bind(competencia),
      db.prepare('SELECT * FROM folhas WHERE competencia = ?').bind(competencia),
    ]);
    // Quem está ativo e não tem salário neste mês, e por quê (para avisar na tela).
    const fim = `${competencia}-31`;
    const { results: semSalario } = await db
      .prepare(
        `SELECT f.id, f.nome, f.salario_centavos, f.admissao,
           (SELECT COALESCE(SUM(v.valor_centavos), 0) FROM lancamentos v WHERE v.funcionario_id = f.id AND v.natureza_pessoal = 'adiantamento' AND v.cancelado = 0 AND substr(v.competencia, 1, 7) = ?1) AS vales,
           (SELECT v.motivo_cancelamento FROM lancamentos v WHERE v.funcionario_id = f.id AND v.natureza_pessoal = 'salario' AND v.cancelado = 1 AND substr(v.competencia, 1, 7) = ?1 ORDER BY v.id DESC LIMIT 1) AS cancelado_motivo
         FROM funcionarios f
         WHERE f.ativo = 1 AND NOT EXISTS (SELECT 1 FROM lancamentos v WHERE v.funcionario_id = f.id AND v.natureza_pessoal = 'salario' AND v.cancelado = 0 AND substr(v.competencia, 1, 7) = ?1)
         ORDER BY f.nome`,
      )
      .bind(competencia)
      .all<{ id: number; nome: string; salario_centavos: number; admissao: string | null; vales: number; cancelado_motivo: string | null }>();
    let erroCategorias: string | null = null;
    try {
      await categorias(db);
    } catch (e) {
      erroCategorias = e instanceof Error ? e.message : 'Plano de contas incompleto.';
    }
    const sem_salario = semSalario.map((f) => ({
      id: f.id,
      nome: f.nome,
      motivo: !f.salario_centavos
        ? 'sem salário no cadastro'
        : f.admissao && f.admissao > fim
          ? 'admissão depois deste mês'
          : f.cancelado_motivo
            ? `salário cancelado (${f.cancelado_motivo})`
            : f.vales >= f.salario_centavos
              ? 'os vales já cobriram o salário'
              : competencia < hojeBR().slice(0, 7)
                ? 'mês anterior ao início da folha automática'
                : 'não foi gerado',
    }));
    return c.json({ competencia, contas: contas.results, recibo: recibo.results[0] ?? null, sem_salario, erro_categorias: erroCategorias });
  })

  /** Dados para conferir a importação do PDF de recibos: funcionários, vales lançados no mês e se o salário já foi pago. */
  .get('/recibos/:competencia', async (c) => {
    const competencia = mes.parse(c.req.param('competencia'));
    const db = c.env.DB;
    const [funcs, recibo] = await db.batch([
      db
        .prepare(
          `SELECT f.id, f.nome, f.codigo_folha, f.setor, f.salario_centavos, f.ativo, f.dia_pagamento,
             (SELECT COALESCE(SUM(v.valor_centavos), 0) FROM lancamentos v WHERE v.funcionario_id = f.id AND v.natureza_pessoal = 'adiantamento'
                AND v.cancelado = 0 AND substr(v.competencia, 1, 7) = ?1) AS vales_centavos,
             (SELECT COALESCE(SUM(v.pago_centavos), 0) FROM v_lancamentos v WHERE v.funcionario_id = f.id AND v.natureza_pessoal = 'salario'
                AND v.cancelado = 0 AND substr(v.competencia, 1, 7) = ?1) AS salario_pago_centavos
           FROM funcionarios f ORDER BY f.ativo DESC, f.nome`,
        )
        .bind(competencia),
      db.prepare('SELECT * FROM folhas WHERE competencia = ?').bind(competencia),
    ]);
    return c.json({
      competencia,
      funcionarios: funcs.results,
      importado: recibo.results[0] ?? null,
      vencimentos: { salario: vencimentoSalario(competencia, null), guias: vencimentoGuias(competencia) },
    });
  })

  /**
   * Lança o que veio no PDF de recibos do contador: o líquido de cada funcionário vira (ou corrige) a conta do salário
   * do mês, e as guias de FGTS e INSS substituem as estimadas. Funcionários novos são cadastrados na hora.
   */
  .post('/recibos/:competencia', async (c) => {
    const competencia = mes.parse(c.req.param('competencia'));
    const d = z
      .object({
        itens: z
          .array(
            z
              .object({
                funcionario_id: z.number().int().positive().nullish(),
                novo: z
                  .object({ nome: z.string().trim().min(2).max(120), funcao: txt(80), admissao: data.nullish().transform((v) => v || null), setor: z.enum(['producao', 'administrativo']) })
                  .nullish(),
                codigo: z.string().trim().max(20).nullish().transform((v) => v || null),
                salario_base_centavos: centavos.default(0),
                bruto_centavos: centavos,
                liquido_centavos: centavos,
                inss_centavos: centavos.default(0),
                vales_centavos: centavos.default(0),
                fgts_centavos: centavos.default(0),
                pro_labore: z.boolean().default(false),
              })
              .refine((i) => i.funcionario_id || i.novo, 'Escolha o funcionário ou cadastre um novo'),
          )
          .min(1, 'Nenhum funcionário para lançar')
          .max(300),
        fgts_centavos: centavos,
        inss_centavos: centavos,
        vencimento_salario: data,
        vencimento_guias: data,
        atualizar_salario: z.boolean().default(true),
      })
      .strict()
      .parse(await c.req.json());
    const db = c.env.DB;
    const u = c.get('usuario');
    const cat = await categorias(db);
    const rotulo = rotuloCompetencia(competencia);
    const comp = `${competencia}-01`;
    const avisos: string[] = [];

    // Funcionários: confere os escolhidos e cadastra os novos.
    const linhas: { it: (typeof d.itens)[number]; f: { id: number; nome: string; setor: 'producao' | 'administrativo'; funcao: string | null; admissao: string | null } }[] = [];
    const vistos = new Set<number>();
    for (const it of d.itens) {
      let f;
      if (it.funcionario_id) {
        f = await db.prepare('SELECT id, nome, setor, funcao, admissao FROM funcionarios WHERE id = ?').bind(it.funcionario_id).first<(typeof linhas)[number]['f']>();
        if (!f) throw new ErroNegocio(400, 'Funcionário não encontrado.');
      } else {
        const n = it.novo!;
        f = await db
          .prepare(
            `INSERT INTO funcionarios (nome, funcao, setor, salario_centavos, admissao, codigo_folha, pro_labore) VALUES (?, ?, ?, ?, ?, ?, ?)
             RETURNING id, nome, setor, funcao, admissao`,
          )
          .bind(n.nome, n.funcao, it.pro_labore ? 'administrativo' : n.setor, it.salario_base_centavos, n.admissao, it.codigo, it.pro_labore ? 1 : 0)
          .first<(typeof linhas)[number]['f']>();
        await registrarAuditoria(db, u, c.req.raw, { acao: 'criar', entidade: 'funcionarios', entidadeId: f!.id, depois: { ...n, origem: 'recibo do contador' } }).run();
      }
      if (vistos.has(f!.id)) throw new ErroNegocio(400, `${f!.nome} aparece duas vezes na importação.`);
      vistos.add(f!.id);
      linhas.push({ it, f: f! });
    }

    // Registro da importação (uma por mês; importar de novo substitui).
    const bruto = linhas.reduce((s, l) => s + l.it.bruto_centavos, 0);
    const liquido = linhas.reduce((s, l) => s + l.it.liquido_centavos, 0);
    const folha = await db
      .prepare(
        `INSERT INTO folhas (competencia, bruto_centavos, liquido_centavos, fgts_centavos, inss_centavos, usuario_id) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (competencia) DO UPDATE SET bruto_centavos = excluded.bruto_centavos, liquido_centavos = excluded.liquido_centavos,
           fgts_centavos = excluded.fgts_centavos, inss_centavos = excluded.inss_centavos, usuario_id = excluded.usuario_id, criado_em = ${AGORA}
         RETURNING id`,
      )
      .bind(competencia, bruto, liquido, d.fgts_centavos, d.inss_centavos, u.id)
      .first<{ id: number }>();
    const folhaId = folha!.id;

    const { results: existentes } = await db
      .prepare(
        `SELECT id, funcionario_id, natureza_pessoal, valor_centavos, pago_centavos, cancelado, motivo_cancelamento, origem_pessoal
         FROM v_lancamentos WHERE natureza_pessoal IN ('salario', 'fgts', 'inss') AND substr(competencia, 1, 7) = ? ORDER BY cancelado, id`,
      )
      .bind(competencia)
      .all<{ id: number; funcionario_id: number | null; natureza_pessoal: string; valor_centavos: number; pago_centavos: number; cancelado: number; motivo_cancelamento: string | null; origem_pessoal: string | null }>();

    const ops: D1PreparedStatement[] = [db.prepare('DELETE FROM folha_itens WHERE folha_id = ?').bind(folhaId)];
    const inserir = (descricao: string, categoria: number, valor: number, venc: string, natureza: string, funcionario: number | null) =>
      db
        .prepare(
          `INSERT INTO lancamentos (tipo, descricao, categoria_id, valor_centavos, vencimento, competencia, funcionario_id, folha_id, natureza_pessoal, grupo, origem_pessoal)
           VALUES ('pagar', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'recibo')`,
        )
        .bind(descricao, categoria, valor, venc, comp, funcionario, folhaId, natureza, `folha-${competencia}`);

    for (const { it, f } of linhas) {
      const outros = Math.max(0, it.bruto_centavos - it.liquido_centavos - it.inss_centavos - it.vales_centavos);
      ops.push(
        db
          .prepare(
            `INSERT INTO folha_itens (folha_id, funcionario_id, bruto_centavos, inss_centavos, outros_descontos_centavos, adiantamentos_centavos, liquido_centavos)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(folhaId, f.id, it.bruto_centavos, it.inss_centavos, outros, it.vales_centavos, it.liquido_centavos),
        db
          .prepare(
            `UPDATE funcionarios SET codigo_folha = COALESCE(?, codigo_folha), funcao = COALESCE(funcao, ?), admissao = COALESCE(admissao, ?),
               salario_centavos = CASE WHEN ? > 0 THEN ? ELSE salario_centavos END, pro_labore = ?, atualizado_em = ${AGORA} WHERE id = ?`,
          )
          .bind(it.codigo, it.novo?.funcao ?? null, it.novo?.admissao ?? null, d.atualizar_salario ? it.salario_base_centavos : 0, it.salario_base_centavos, it.pro_labore ? 1 : 0, f.id),
      );
      const doFunc = existentes.filter((e) => e.natureza_pessoal === 'salario' && e.funcionario_id === f.id);
      if (doFunc.some((e) => e.pago_centavos > 0 && !e.cancelado)) {
        avisos.push(`O salário de ${f.nome} já tinha pagamento registrado; não foi alterado.`);
        continue;
      }
      const descricao = `${it.pro_labore ? 'Pró-labore' : 'Salário'} ${rotulo} · ${f.nome}`;
      const catFunc = it.pro_labore ? cat.pro_labore : cat[f.setor];
      const [principal, ...resto] = doFunc;
      for (const e of resto)
        if (!e.cancelado) ops.push(db.prepare(`UPDATE lancamentos SET cancelado = 1, motivo_cancelamento = 'Substituído pelo recibo do contador', atualizado_em = ${AGORA} WHERE id = ?`).bind(e.id));
      if (principal && it.liquido_centavos > 0)
        ops.push(
          db
            .prepare(
              `UPDATE lancamentos SET valor_centavos = ?, vencimento = ?, descricao = ?, categoria_id = ?, folha_id = ?, origem_pessoal = 'recibo',
                 cancelado = 0, motivo_cancelamento = NULL, atualizado_em = ${AGORA} WHERE id = ?`,
            )
            .bind(it.liquido_centavos, d.vencimento_salario, descricao, catFunc, folhaId, principal.id),
        );
      else if (principal)
        ops.push(db.prepare(`UPDATE lancamentos SET cancelado = 1, motivo_cancelamento = 'Recibo do contador sem valor a pagar', origem_pessoal = 'recibo', atualizado_em = ${AGORA} WHERE id = ?`).bind(principal.id));
      else if (it.liquido_centavos > 0) ops.push(inserir(descricao, catFunc, it.liquido_centavos, d.vencimento_salario, 'salario', f.id));
    }

    // Guias: as estimadas (ou de uma importação anterior) que não foram pagas saem; entram as do recibo, divididas por setor.
    const brutoSetor = { producao: 0, administrativo: 0 };
    for (const l of linhas) brutoSetor[l.f.setor] += l.it.bruto_centavos;
    const dividir = (total: number) => {
      const prod = bruto ? Math.round((total * brutoSetor.producao) / bruto) : total;
      return { producao: prod, administrativo: total - prod };
    };
    for (const [natureza, total] of [['fgts', d.fgts_centavos], ['inss', d.inss_centavos]] as const) {
      const guias = existentes.filter((e) => e.natureza_pessoal === natureza && !e.cancelado);
      if (guias.some((e) => e.pago_centavos > 0)) {
        avisos.push(`A guia de ${natureza.toUpperCase()} de ${rotulo} já tinha pagamento registrado; confira o valor em Lançamentos.`);
        continue;
      }
      for (const e of guias) ops.push(db.prepare(`UPDATE lancamentos SET cancelado = 1, motivo_cancelamento = 'Substituído pelo recibo do contador', atualizado_em = ${AGORA} WHERE id = ?`).bind(e.id));
      const partes = dividir(total);
      const dois = partes.producao > 0 && partes.administrativo > 0;
      for (const setor of ['producao', 'administrativo'] as const)
        if (partes[setor] > 0)
          ops.push(inserir(`${natureza.toUpperCase()} ${rotulo}${dois ? ` · ${setor === 'producao' ? 'produção' : 'escritório'}` : ''}`, cat[setor], partes[setor], d.vencimento_guias, natureza, null));
    }
    ops.push(registrarAuditoria(db, u, c.req.raw, { acao: 'importar_recibos', entidade: 'folhas', entidadeId: folhaId, depois: { competencia, ...d } }));
    await db.batch(ops);
    // Funcionários novos já ganham o salário automático do mês atual.
    await sincronizarFolha(db, hojeBR().slice(0, 7), true);
    return c.json({ ok: true, folha_id: folhaId, liquido_centavos: liquido, avisos }, 201);
  });
