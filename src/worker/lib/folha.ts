import { ErroNegocio } from './crud';
import { hojeBR } from './datas';

/**
 * Folha automática.
 * Todo mês cada funcionário ativo ganha uma conta a pagar de salário (competência = o mês; vence no dia de pagamento
 * do mês seguinte). Os vales lançados no mês abatem dessa conta. FGTS e INSS entram como contas estimadas, por setor,
 * para conferir quando a guia chegar. Contas que vieram do recibo do contador ou que foram alteradas à mão não são mais mexidas.
 */

const AGORA = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
export const MOTIVO_AUTO = 'Automático: vales cobriram o valor';

export type Setor = 'producao' | 'administrativo';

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

function mesSeguinte(competencia: string) {
  const [a, m] = competencia.split('-').map(Number);
  return m === 12 ? { ano: a + 1, mes: 1 } : { ano: a, mes: m + 1 };
}

/** Quando vence o salário da competência AAAA-MM: no dia escolhido do mês seguinte, ou no 5º dia útil. */
export function vencimentoSalario(competencia: string, dia: number | null | undefined) {
  const { ano, mes } = mesSeguinte(competencia);
  if (!dia) return quintoDiaUtil(ano, mes);
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${String(mes).padStart(2, '0')}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
}

/** FGTS e INSS (DCTFWeb) vencem dia 20 do mês seguinte. */
export function vencimentoGuias(competencia: string) {
  const { ano, mes } = mesSeguinte(competencia);
  return `${ano}-${String(mes).padStart(2, '0')}-20`;
}

/** INSS do empregado pela tabela progressiva (estimativa; o valor certo vem do recibo do contador). */
export function inssEstimado(salario: number) {
  const faixas: [number, number][] = [
    [151800, 0.075],
    [279388, 0.09],
    [419083, 0.12],
    [815741, 0.14],
  ];
  let anterior = 0;
  let total = 0;
  for (const [teto, aliq] of faixas) {
    if (salario <= anterior) break;
    total += (Math.min(salario, teto) - anterior) * aliq;
    anterior = teto;
  }
  return Math.round(total);
}

export const rotuloCompetencia = (competencia: string) => `${competencia.slice(5, 7)}/${competencia.slice(0, 4)}`;

export async function categoriasPessoal(db: D1Database) {
  const { results } = await db.prepare("SELECT id, codigo FROM plano_contas WHERE codigo IN ('4.01', '5.01', '5.02', '5.03')").all<{ id: number; codigo: string }>();
  const m: Record<string, number | undefined> = Object.fromEntries(results.map((r) => [r.codigo, r.id]));
  // Plano de contas recodificado: usa a primeira categoria da linha certa da DRE.
  const porGrupo = async (grupo: string) =>
    (await db.prepare("SELECT id FROM plano_contas WHERE grupo = ? AND tipo = 'despesa' ORDER BY codigo LIMIT 1").bind(grupo).first<{ id: number }>())?.id;
  m['4.01'] ??= await porGrupo('custo_servico');
  m['5.01'] ??= await porGrupo('despesa_pessoal');
  if (!m['4.01'] || !m['5.01']) throw new ErroNegocio(400, 'Faltam no plano de contas as categorias 4.01 (mão de obra de produção) e 5.01 (salários administrativos).');
  return { producao: m['4.01'] as number, administrativo: m['5.01'] as number, beneficio: (m['5.03'] ?? m['5.01']) as number, pro_labore: (m['5.02'] ?? m['5.01']) as number };
}

interface Existente {
  id: number;
  funcionario_id: number | null;
  natureza_pessoal: string;
  categoria_id: number | null;
  valor_centavos: number;
  pago_centavos: number;
  cancelado: number;
  motivo_cancelamento: string | null;
  origem_pessoal: string | null;
}

/** Ajusta uma conta automática para o valor desejado (cria, altera, cancela ou reativa). */
function ajustar(db: D1Database, e: Existente, desejado: number): D1PreparedStatement | null {
  if (e.origem_pessoal !== 'automatico' || e.pago_centavos > 0) return null;
  if (desejado > 0) {
    if (e.cancelado && e.motivo_cancelamento === MOTIVO_AUTO)
      return db.prepare(`UPDATE lancamentos SET cancelado = 0, motivo_cancelamento = NULL, valor_centavos = ?, atualizado_em = ${AGORA} WHERE id = ?`).bind(desejado, e.id);
    if (!e.cancelado && e.valor_centavos !== desejado)
      return db.prepare(`UPDATE lancamentos SET valor_centavos = ?, atualizado_em = ${AGORA} WHERE id = ?`).bind(desejado, e.id);
    return null;
  }
  if (!e.cancelado) return db.prepare(`UPDATE lancamentos SET cancelado = 1, motivo_cancelamento = ?, atualizado_em = ${AGORA} WHERE id = ?`).bind(MOTIVO_AUTO, e.id);
  return null;
}

const ultimaSync = new Map<string, number>();

/**
 * Garante as contas automáticas da competência AAAA-MM. É idempotente e barata: pode ser chamada sempre que
 * alguém abre o financeiro. Com `forcar` ignora o intervalo mínimo entre execuções.
 */
export async function sincronizarFolha(db: D1Database, competencia: string, forcar = false) {
  const agora = Date.now();
  if (!forcar && agora - (ultimaSync.get(competencia) ?? 0) < 20_000) return;
  ultimaSync.set(competencia, agora);

  let cat: Awaited<ReturnType<typeof categoriasPessoal>>;
  try {
    cat = await categoriasPessoal(db);
  } catch {
    return; // plano de contas sem as categorias: nada a fazer
  }
  // Contas novas só nascem do mês atual em diante; meses passados só têm as automáticas ajustadas (ex.: vale lançado depois).
  const podeCriar = competencia >= hojeBR().slice(0, 7);
  const [a, m] = competencia.split('-').map(Number);
  const ultimoDia = `${competencia}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`;
  const comp = `${competencia}-01`;
  const rotulo = rotuloCompetencia(competencia);

  const [funcs, vales, existentes] = await db.batch([
    db
      .prepare(
        `SELECT id, nome, setor, salario_centavos, dia_pagamento, pro_labore FROM funcionarios
         WHERE ativo = 1 AND salario_centavos > 0 AND (admissao IS NULL OR admissao <= ?)`,
      )
      .bind(ultimoDia),
    db
      .prepare(
        `SELECT funcionario_id, SUM(valor_centavos) AS total FROM lancamentos
         WHERE natureza_pessoal = 'adiantamento' AND cancelado = 0 AND substr(competencia, 1, 7) = ? GROUP BY funcionario_id`,
      )
      .bind(competencia),
    db
      .prepare(
        `SELECT id, funcionario_id, natureza_pessoal, categoria_id, valor_centavos, pago_centavos, cancelado, motivo_cancelamento, origem_pessoal
         FROM v_lancamentos WHERE natureza_pessoal IN ('salario', 'fgts', 'inss') AND substr(competencia, 1, 7) = ?
         ORDER BY cancelado, id`,
      )
      .bind(competencia),
  ]);
  const lista = funcs.results as { id: number; nome: string; setor: Setor; salario_centavos: number; dia_pagamento: number | null; pro_labore: number }[];
  const valePor = new Map((vales.results as { funcionario_id: number; total: number }[]).map((v) => [v.funcionario_id, v.total]));
  const exist = existentes.results as unknown as Existente[];

  const ops: D1PreparedStatement[] = [];
  const inserir = (descricao: string, categoria: number, valor: number, venc: string, natureza: string, funcionario: number | null) =>
    db
      .prepare(
        `INSERT INTO lancamentos (tipo, descricao, categoria_id, valor_centavos, vencimento, competencia, funcionario_id, natureza_pessoal, grupo, origem_pessoal)
         VALUES ('pagar', ?, ?, ?, ?, ?, ?, ?, ?, 'automatico')`,
      )
      .bind(descricao, categoria, valor, venc, comp, funcionario, natureza, `folha-${competencia}`);

  // Salários
  for (const f of lista) {
    const desejado = f.salario_centavos - (valePor.get(f.id) ?? 0);
    const e = exist.find((x) => x.natureza_pessoal === 'salario' && x.funcionario_id === f.id);
    if (!e) {
      if (desejado > 0 && podeCriar) ops.push(inserir(`${f.pro_labore ? 'Pró-labore' : 'Salário'} ${rotulo} · ${f.nome}`, f.pro_labore ? cat.pro_labore : cat[f.setor], desejado, vencimentoSalario(competencia, f.dia_pagamento), 'salario', f.id));
    } else {
      const op = ajustar(db, e, desejado);
      if (op) ops.push(op);
    }
  }

  // Guias estimadas por setor (só enquanto nenhuma guia veio do recibo ou foi lançada à mão)
  const setores: Setor[] = ['producao', 'administrativo'];
  const base = { producao: 0, administrativo: 0 };
  const inss = { producao: 0, administrativo: 0 };
  for (const f of lista) {
    if (!f.pro_labore) base[f.setor] += f.salario_centavos;
    inss[f.setor] += f.pro_labore ? Math.round(Math.min(f.salario_centavos, 815741) * 0.11) : inssEstimado(f.salario_centavos);
  }
  const doisSetores = (base.producao > 0 || inss.producao > 0) && (base.administrativo > 0 || inss.administrativo > 0);
  for (const natureza of ['fgts', 'inss'] as const) {
    const daNatureza = exist.filter((x) => x.natureza_pessoal === natureza);
    if (daNatureza.some((x) => x.origem_pessoal !== 'automatico' && !x.cancelado)) continue;
    for (const setor of setores) {
      const desejado = natureza === 'fgts' ? Math.round(base[setor] * 0.08) : inss[setor];
      const e = daNatureza.find((x) => x.categoria_id === cat[setor] && x.origem_pessoal === 'automatico');
      if (!e) {
        if (desejado > 0 && podeCriar)
          ops.push(
            inserir(
              `${natureza.toUpperCase()} ${rotulo}${doisSetores ? ` · ${setor === 'producao' ? 'produção' : 'escritório'}` : ''} (estimado, confira a guia)`,
              cat[setor],
              desejado,
              vencimentoGuias(competencia),
              natureza,
              null,
            ),
          );
      } else {
        const op = ajustar(db, e, desejado);
        if (op) ops.push(op);
      }
    }
  }
  if (ops.length) await db.batch(ops);
}

/** Mês atual (AAAA-MM) no fuso de São Paulo. */
export const competenciaDe = (dataISO: string) => dataISO.slice(0, 7);
