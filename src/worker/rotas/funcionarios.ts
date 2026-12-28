import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../tipos';
import { exigirPermissao } from '../autenticacao';
import { registrarAuditoria } from '../auditoria';
import { ErroNegocio } from '../lib/crud';
import { cpfValido } from '../lib/documentos';
import { hojeBR } from '../lib/datas';

/**
 * Funcionários: cadastro simples, adiantamentos e outros pagamentos, e o fechamento da folha do mês.
 * Cada valor vira conta a pagar na categoria do setor (4.01 produção, 5.01 administrativo; benefícios em 5.03),
 * com a competência no mês da folha, para entrar na DRE no mês certo.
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
    admissao: data.nullish().transform((v) => v || null),
    pix: txt(120),
    telefone: txt(30),
    observacoes: txt(1000),
    ativo: z.boolean().optional(),
  })
  .strict();

/** 5º dia útil do mês (sem contar sábados e domingos; feriados ficam por conta do ajuste manual). */
export function quintoDiaUtil(ano: number, mes1a12: number) {
  let uteis = 0;
  for (let d = 1; d <= 31; d++) {
    const dt = new Date(Date.UTC(ano, mes1a12 - 1, d));
    if (dt.getUTCMonth() !== mes1a12 - 1) break;
    const dia = dt.getUTCDay();
    if (dia !== 0 && dia !== 6 && ++uteis === 5) return dt.toISOString().slice(0, 10);
  }
  return `${ano}-${String(mes1a12).padStart(2, '0')}-05`;
}

/** Datas padrão de pagamento da folha da competência AAAA-MM: salário no 5º dia útil, FGTS e INSS dia 20 do mês seguinte. */
export function vencimentosPadrao(competencia: string) {
  const [a, m] = competencia.split('-').map(Number);
  const ano = m === 12 ? a + 1 : a;
  const mesSeg = m === 12 ? 1 : m + 1;
  const mm = String(mesSeg).padStart(2, '0');
  return { salario: quintoDiaUtil(ano, mesSeg), fgts: `${ano}-${mm}-20`, inss: `${ano}-${mm}-20` };
}

async function categorias(db: D1Database) {
  const { results } = await db.prepare("SELECT id, codigo FROM plano_contas WHERE codigo IN ('4.01', '5.01', '5.03')").all<{ id: number; codigo: string }>();
  const m = Object.fromEntries(results.map((r) => [r.codigo, r.id]));
  if (!m['4.01'] || !m['5.01']) throw new ErroNegocio(400, 'Faltam no plano de contas as categorias 4.01 (mão de obra de produção) e 5.01 (salários administrativos).');
  return { producao: m['4.01'] as number, administrativo: m['5.01'] as number, beneficio: (m['5.03'] ?? m['5.01']) as number };
}

const SQL_PAGAMENTOS = `
  SELECT v.id, v.descricao, v.natureza_pessoal, v.valor_centavos, v.pago_centavos, v.saldo_centavos, v.vencimento, v.competencia,
         v.situacao, v.cancelado, v.folha_id, v.observacoes, v.ultima_baixa
  FROM v_lancamentos v`;

export const rotasFuncionarios = new Hono<AppEnv>()
  .use(exigirPermissao('financeiro'))

  .get('/', async (c) => {
    const situacao = c.req.query('situacao') ?? 'ativos';
    const { results } = await c.env.DB.prepare(
      `SELECT f.*,
         (SELECT COALESCE(SUM(v.saldo_centavos), 0) FROM v_lancamentos v WHERE v.funcionario_id = f.id AND v.natureza_pessoal = 'adiantamento' AND v.cancelado = 0 AND v.saldo_centavos > 0) AS adiantamentos_abertos_centavos,
         (SELECT COALESCE(SUM(v.valor_centavos), 0) FROM v_lancamentos v WHERE v.funcionario_id = f.id AND v.natureza_pessoal = 'adiantamento' AND v.cancelado = 0 AND v.folha_id IS NULL
            AND substr(v.competencia, 1, 7) = strftime('%Y-%m', 'now', '-3 hours')) AS adiantamentos_mes_centavos
       FROM funcionarios f
       ${situacao === 'todos' ? '' : `WHERE f.ativo = ${situacao === 'inativos' ? 0 : 1}`}
       ORDER BY f.nome`,
    ).all();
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
        `INSERT INTO funcionarios (nome, cpf, funcao, setor, salario_centavos, admissao, pix, telefone, observacoes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
      )
      .bind(d.nome, d.cpf, d.funcao, d.setor, d.salario_centavos, d.admissao, d.pix, d.telefone, d.observacoes)
      .first<{ id: number }>();
    await registrarAuditoria(db, c.get('usuario'), c.req.raw, { acao: 'criar', entidade: 'funcionarios', entidadeId: novo!.id, depois: novo }).run();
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
          `UPDATE funcionarios SET nome = ?, cpf = ?, funcao = ?, setor = ?, salario_centavos = ?, admissao = ?, pix = ?, telefone = ?, observacoes = ?, ativo = ?, atualizado_em = ${AGORA} WHERE id = ?`,
        )
        .bind(d.nome, d.cpf, d.funcao, d.setor, d.salario_centavos, d.admissao, d.pix, d.telefone, d.observacoes, ativo, id),
      db.prepare('SELECT * FROM funcionarios WHERE id = ?').bind(id),
    ]);
    await registrarAuditoria(db, c.get('usuario'), c.req.raw, { acao: 'alterar', entidade: 'funcionarios', entidadeId: id, antes, depois: depois.results[0] }).run();
    return c.json(depois.results[0]);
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

  // ---------- Folha do mês ----------

  /** Prévia da folha: funcionários ativos com salário, adiantamentos do mês a descontar e as datas padrão. */
  .get('/folha/:competencia', async (c) => {
    const competencia = mes.parse(c.req.param('competencia'));
    const db = c.env.DB;
    const folha = await db.prepare('SELECT * FROM folhas WHERE competencia = ?').bind(competencia).first<{ id: number }>();
    if (folha) {
      const { results: itens } = await db
        .prepare('SELECT i.*, f.nome, f.setor, f.funcao FROM folha_itens i JOIN funcionarios f ON f.id = i.funcionario_id WHERE i.folha_id = ? ORDER BY f.nome')
        .bind(folha.id)
        .all();
      const { results: contas } = await db.prepare(`${SQL_PAGAMENTOS} WHERE v.folha_id = ? ORDER BY v.natureza_pessoal, v.descricao`).bind(folha.id).all<{ pago_centavos: number }>();
      return c.json({ competencia, fechada: true, folha, itens, contas, algum_pago: contas.some((x) => x.pago_centavos > 0) });
    }
    const { results } = await db
      .prepare(
        `SELECT f.id AS funcionario_id, f.nome, f.setor, f.funcao, f.salario_centavos,
           (SELECT COALESCE(SUM(v.valor_centavos), 0) FROM v_lancamentos v
             WHERE v.funcionario_id = f.id AND v.natureza_pessoal = 'adiantamento' AND v.cancelado = 0 AND v.folha_id IS NULL
               AND substr(v.competencia, 1, 7) = ?) AS adiantamentos_centavos
         FROM funcionarios f WHERE f.ativo = 1 ORDER BY f.nome`,
      )
      .bind(competencia)
      .all();
    return c.json({ competencia, fechada: false, itens: results, vencimentos: vencimentosPadrao(competencia) });
  })

  /** Fecha a folha: lança o líquido de cada funcionário e as guias de FGTS e INSS no contas a pagar. */
  .post('/folha/:competencia', async (c) => {
    const competencia = mes.parse(c.req.param('competencia'));
    const d = z
      .object({
        itens: z
          .array(
            z.object({
              funcionario_id: z.number().int().positive(),
              bruto_centavos: centavos,
              inss_centavos: centavos.default(0),
              outros_descontos_centavos: centavos.default(0),
            }),
          )
          .min(1, 'Inclua ao menos um funcionário')
          .max(300),
        fgts_centavos: centavos,
        inss_guia_centavos: centavos,
        vencimento_salario: data,
        vencimento_fgts: data,
        vencimento_inss: data,
      })
      .strict()
      .parse(await c.req.json());
    const db = c.env.DB;
    if (await db.prepare('SELECT id FROM folhas WHERE competencia = ?').bind(competencia).first()) throw new ErroNegocio(409, 'A folha deste mês já foi fechada.');
    const cat = await categorias(db);
    const [a, m] = competencia.split('-');
    const rotuloMes = `${m}/${a}`;
    const comp = `${competencia}-01`;

    // Dados atuais de cada funcionário e os adiantamentos do mês ainda não descontados.
    const linhas = [];
    for (const it of d.itens) {
      const f = await db.prepare('SELECT id, nome, setor FROM funcionarios WHERE id = ?').bind(it.funcionario_id).first<{ id: number; nome: string; setor: 'producao' | 'administrativo' }>();
      if (!f) throw new ErroNegocio(400, 'Funcionário não encontrado.');
      const adi = await db
        .prepare(
          `SELECT id, valor_centavos FROM lancamentos WHERE funcionario_id = ? AND natureza_pessoal = 'adiantamento' AND cancelado = 0 AND folha_id IS NULL AND substr(competencia, 1, 7) = ?`,
        )
        .bind(f.id, competencia)
        .all<{ id: number; valor_centavos: number }>();
      const adiantamentos = adi.results.reduce((s, x) => s + x.valor_centavos, 0);
      const liquido = it.bruto_centavos - it.inss_centavos - it.outros_descontos_centavos - adiantamentos;
      if (liquido < 0) throw new ErroNegocio(400, `O líquido de ${f.nome} ficou negativo. Confira o salário, os descontos e os adiantamentos.`);
      linhas.push({ ...it, f, adiantamentos, adiantamento_ids: adi.results.map((x) => x.id), liquido });
    }

    const bruto = linhas.reduce((s, l) => s + l.bruto_centavos, 0);
    const liquidoTotal = linhas.reduce((s, l) => s + l.liquido, 0);
    const u = c.get('usuario');
    const r = await db
      .prepare('INSERT INTO folhas (competencia, bruto_centavos, liquido_centavos, fgts_centavos, inss_centavos, usuario_id) VALUES (?, ?, ?, ?, ?, ?) RETURNING id')
      .bind(competencia, bruto, liquidoTotal, d.fgts_centavos, d.inss_guia_centavos, u.id)
      .first<{ id: number }>();
    const folhaId = r!.id;

    // Guias divididas pelo setor (proporcional ao bruto), para cada parte cair na linha certa da DRE.
    const brutoSetor = { producao: 0, administrativo: 0 };
    for (const l of linhas) brutoSetor[l.f.setor] += l.bruto_centavos;
    const dividir = (total: number) => {
      const prod = bruto ? Math.round((total * brutoSetor.producao) / bruto) : total;
      return { producao: prod, administrativo: total - prod };
    };
    const lancar = (descricao: string, categoria: number, valor: number, venc: string, natureza: string, funcionario: number | null) =>
      db
        .prepare(
          `INSERT INTO lancamentos (tipo, descricao, categoria_id, valor_centavos, vencimento, competencia, funcionario_id, folha_id, natureza_pessoal, grupo)
           VALUES ('pagar', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(descricao, categoria, valor, venc, comp, funcionario, folhaId, natureza, `folha-${competencia}`);

    const ops: D1PreparedStatement[] = [];
    for (const l of linhas) {
      ops.push(
        db
          .prepare(
            `INSERT INTO folha_itens (folha_id, funcionario_id, bruto_centavos, inss_centavos, outros_descontos_centavos, adiantamentos_centavos, liquido_centavos)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(folhaId, l.f.id, l.bruto_centavos, l.inss_centavos, l.outros_descontos_centavos, l.adiantamentos, l.liquido),
      );
      if (l.liquido > 0) ops.push(lancar(`Salário ${rotuloMes} · ${l.f.nome}`, cat[l.f.setor], l.liquido, d.vencimento_salario, 'salario', l.f.id));
      if (l.adiantamento_ids.length)
        ops.push(db.prepare(`UPDATE lancamentos SET folha_id = ? WHERE id IN (${l.adiantamento_ids.map(() => '?').join(',')})`).bind(folhaId, ...l.adiantamento_ids));
    }
    for (const [setor, valor] of Object.entries(dividir(d.fgts_centavos)) as ['producao' | 'administrativo', number][])
      if (valor > 0) ops.push(lancar(`FGTS ${rotuloMes}${brutoSetor.administrativo && brutoSetor.producao ? ` · ${setor === 'producao' ? 'produção' : 'administrativo'}` : ''}`, cat[setor], valor, d.vencimento_fgts, 'fgts', null));
    for (const [setor, valor] of Object.entries(dividir(d.inss_guia_centavos)) as ['producao' | 'administrativo', number][])
      if (valor > 0) ops.push(lancar(`INSS ${rotuloMes}${brutoSetor.administrativo && brutoSetor.producao ? ` · ${setor === 'producao' ? 'produção' : 'administrativo'}` : ''}`, cat[setor], valor, d.vencimento_inss, 'inss', null));
    ops.push(registrarAuditoria(db, u, c.req.raw, { acao: 'fechar_folha', entidade: 'folhas', entidadeId: folhaId, depois: { competencia, ...d } }));
    try {
      await db.batch(ops);
    } catch (e) {
      await db.prepare('DELETE FROM folhas WHERE id = ?').bind(folhaId).run();
      throw e;
    }
    return c.json({ ok: true, folha_id: folhaId, liquido_centavos: liquidoTotal }, 201);
  })

  /** Reabre a folha (apaga o que ela lançou), se nada tiver sido pago ainda. Os adiantamentos voltam a ficar pendentes. */
  .delete('/folha/:competencia', async (c) => {
    const competencia = mes.parse(c.req.param('competencia'));
    const db = c.env.DB;
    const folha = await db.prepare('SELECT * FROM folhas WHERE competencia = ?').bind(competencia).first<{ id: number }>();
    if (!folha) throw new ErroNegocio(404, 'Folha não encontrada.');
    const pago = await db
      .prepare("SELECT COUNT(*) AS n FROM v_lancamentos WHERE folha_id = ? AND natureza_pessoal <> 'adiantamento' AND pago_centavos > 0")
      .bind(folha.id)
      .first<{ n: number }>();
    if (pago!.n) throw new ErroNegocio(400, 'Algum salário ou guia desta folha já foi pago. Estorne o pagamento antes de reabrir.');
    const { results: lancs } = await db.prepare("SELECT * FROM lancamentos WHERE folha_id = ? AND natureza_pessoal <> 'adiantamento'").bind(folha.id).all();
    await db.batch([
      registrarAuditoria(db, c.get('usuario'), c.req.raw, { acao: 'reabrir_folha', entidade: 'folhas', entidadeId: folha.id, antes: { folha, lancamentos: lancs } }),
      // Com pagamento estornado não dá para apagar: fica cancelado.
      db
        .prepare(
          `UPDATE lancamentos SET cancelado = 1, motivo_cancelamento = 'Folha reaberta', folha_id = NULL, atualizado_em = ${AGORA}
           WHERE folha_id = ? AND natureza_pessoal <> 'adiantamento' AND id IN (SELECT lancamento_id FROM baixas)`,
        )
        .bind(folha.id),
      db.prepare("DELETE FROM lancamentos WHERE folha_id = ? AND natureza_pessoal <> 'adiantamento'").bind(folha.id),
      db.prepare('UPDATE lancamentos SET folha_id = NULL WHERE folha_id = ?').bind(folha.id),
      db.prepare('DELETE FROM folha_itens WHERE folha_id = ?').bind(folha.id),
      db.prepare('DELETE FROM folhas WHERE id = ?').bind(folha.id),
    ]);
    return c.json({ ok: true });
  })

  /** Lista das folhas fechadas. */
  .get('/folhas', async (c) => {
    const { results } = await c.env.DB.prepare(
      `SELECT fo.*, (SELECT COUNT(*) FROM folha_itens i WHERE i.folha_id = fo.id) AS funcionarios FROM folhas fo ORDER BY fo.competencia DESC LIMIT 36`,
    ).all();
    return c.json({ folhas: results, hoje: hojeBR() });
  });
