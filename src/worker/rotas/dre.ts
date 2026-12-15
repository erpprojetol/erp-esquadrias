import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../tipos';
import { exigirPermissao } from '../autenticacao';
import { hojeBR } from '../lib/datas';

/**
 * DRE gerencial.
 * - Competência: títulos (pagar/receber, não cancelados) pela data de competência.
 * - Caixa: pagamentos/recebimentos efetivos pela data da baixa, com juros e descontos.
 */

type Grupo =
  | 'receita_bruta' | 'deducoes' | 'custo_material' | 'custo_servico' | 'despesa_pessoal' | 'despesa_administrativa'
  | 'despesa_comercial' | 'despesa_financeira' | 'receita_financeira' | 'impostos_lucro' | 'investimento' | 'outras';

/** Estrutura da DRE: grupos (somam categorias) e totais (fórmulas sobre linhas anteriores). */
const ESTRUTURA: ({ chave: string; rotulo: string } & ({ grupo: Grupo; sinal: 1 | -1 } | { formula: string[] }))[] = [
  { chave: 'receita_bruta', rotulo: 'Receita bruta', grupo: 'receita_bruta', sinal: 1 },
  { chave: 'deducoes', rotulo: '(−) Impostos e deduções sobre vendas', grupo: 'deducoes', sinal: -1 },
  { chave: 'receita_liquida', rotulo: '= Receita líquida', formula: ['receita_bruta', 'deducoes'] },
  { chave: 'custo_material', rotulo: '(−) Custo de materiais', grupo: 'custo_material', sinal: -1 },
  { chave: 'custo_servico', rotulo: '(−) Mão de obra, instalação e obra', grupo: 'custo_servico', sinal: -1 },
  { chave: 'lucro_bruto', rotulo: '= Lucro bruto (margem de contribuição)', formula: ['receita_liquida', 'custo_material', 'custo_servico'] },
  { chave: 'despesa_pessoal', rotulo: '(−) Despesas com pessoal', grupo: 'despesa_pessoal', sinal: -1 },
  { chave: 'despesa_administrativa', rotulo: '(−) Despesas administrativas', grupo: 'despesa_administrativa', sinal: -1 },
  { chave: 'despesa_comercial', rotulo: '(−) Despesas comerciais', grupo: 'despesa_comercial', sinal: -1 },
  { chave: 'resultado_operacional', rotulo: '= Resultado operacional', formula: ['lucro_bruto', 'despesa_pessoal', 'despesa_administrativa', 'despesa_comercial'] },
  { chave: 'receita_financeira', rotulo: '(+) Receitas financeiras', grupo: 'receita_financeira', sinal: 1 },
  { chave: 'despesa_financeira', rotulo: '(−) Despesas financeiras', grupo: 'despesa_financeira', sinal: -1 },
  { chave: 'outras', rotulo: '(±) Outras receitas e despesas', grupo: 'outras', sinal: 1 },
  { chave: 'resultado_antes_ir', rotulo: '= Resultado antes do IR/CSLL', formula: ['resultado_operacional', 'receita_financeira', 'despesa_financeira', 'outras'] },
  { chave: 'impostos_lucro', rotulo: '(−) IR e CSLL', grupo: 'impostos_lucro', sinal: -1 },
  { chave: 'lucro_liquido', rotulo: '= Lucro líquido', formula: ['resultado_antes_ir', 'impostos_lucro'] },
];

const mesesEntre = (de: string, ate: string) => {
  const out: string[] = [];
  let [a, m] = de.split('-').map(Number);
  const [a2, m2] = ate.split('-').map(Number);
  while (a < a2 || (a === a2 && m <= m2)) {
    out.push(`${a}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) {
      m = 1;
      a++;
    }
    if (out.length > 36) break;
  }
  return out;
};

export const rotasDre = new Hono<AppEnv>()
  .use(exigirPermissao('dre'))
  .get('/', async (c) => {
    const hoje = hojeBR();
    const mesAtual = hoje.slice(0, 7);
    const q = z
      .object({
        de: z.string().regex(/^\d{4}-\d{2}$/).optional(),
        ate: z.string().regex(/^\d{4}-\d{2}$/).optional(),
        regime: z.enum(['competencia', 'caixa']).default('competencia'),
        centro_custo_id: z.coerce.number().int().positive().optional(),
        pedido_id: z.coerce.number().int().positive().optional(),
      })
      .parse(c.req.query());
    const ate = q.ate ?? mesAtual;
    const de = q.de ?? `${ate.slice(0, 4)}-01`;
    const meses = mesesEntre(de, ate);
    const ini = `${meses[0]}-01`;
    const fim = `${meses[meses.length - 1]}-31`;

    const filtros: string[] = [];
    const binds: unknown[] = [ini, fim];
    if (q.centro_custo_id) {
      filtros.push('l.centro_custo_id = ?');
      binds.push(q.centro_custo_id);
    }
    if (q.pedido_id) {
      filtros.push('l.pedido_id = ?');
      binds.push(q.pedido_id);
    }
    const extra = filtros.length ? ' AND ' + filtros.join(' AND ') : '';

    type Linha = { mes: string; categoria_id: number; valor: number };
    let linhas: Linha[];
    if (q.regime === 'competencia') {
      linhas = (
        await c.env.DB.prepare(
          `SELECT substr(l.competencia, 1, 7) AS mes, l.categoria_id, SUM(l.valor_centavos) AS valor
           FROM lancamentos l WHERE l.cancelado = 0 AND l.categoria_id IS NOT NULL AND l.competencia BETWEEN ? AND ?${extra}
           GROUP BY 1, 2`,
        )
          .bind(...binds)
          .all<Linha>()
      ).results;
    } else {
      // Caixa: principal na categoria do título; juros e descontos vão para as linhas financeiras.
      const { results } = await c.env.DB.prepare(
        `SELECT substr(b.data, 1, 7) AS mes, l.categoria_id, l.tipo,
                SUM(b.valor_centavos) AS principal, SUM(b.juros_centavos) AS juros, SUM(b.desconto_centavos) AS desconto
         FROM baixas b JOIN lancamentos l ON l.id = b.lancamento_id
         WHERE b.estornado = 0 AND l.categoria_id IS NOT NULL AND b.data BETWEEN ? AND ?${extra}
         GROUP BY 1, 2, 3`,
      )
        .bind(...binds)
        .all<{ mes: string; categoria_id: number; tipo: string; principal: number; juros: number; desconto: number }>();
      const cat = async (codigo: string) =>
        (await c.env.DB.prepare('SELECT id FROM plano_contas WHERE codigo = ?').bind(codigo).first<{ id: number }>())?.id ?? null;
      const [jurosPagos, jurosRecebidos, descontosConcedidos] = await Promise.all([cat('8.02'), cat('1.04'), cat('2.02')]);
      linhas = [];
      for (const r of results) {
        linhas.push({ mes: r.mes, categoria_id: r.categoria_id, valor: r.principal });
        if (r.tipo === 'pagar') {
          if (r.juros && jurosPagos) linhas.push({ mes: r.mes, categoria_id: jurosPagos, valor: r.juros });
          if (r.desconto && jurosRecebidos) linhas.push({ mes: r.mes, categoria_id: jurosRecebidos, valor: r.desconto }); // desconto obtido
        } else {
          if (r.juros && jurosRecebidos) linhas.push({ mes: r.mes, categoria_id: jurosRecebidos, valor: r.juros });
          if (r.desconto && descontosConcedidos) linhas.push({ mes: r.mes, categoria_id: descontosConcedidos, valor: r.desconto });
        }
      }
    }

    const { results: categorias } = await c.env.DB.prepare('SELECT id, codigo, nome, tipo, grupo FROM plano_contas').all<{
      id: number;
      codigo: string;
      nome: string;
      tipo: string;
      grupo: Grupo;
    }>();
    const porId = new Map(categorias.map((x) => [x.id, x]));

    // Soma por categoria e mês, com sinal: receitas +, despesas − (inclusive em "outras").
    const valoresCat = new Map<number, Record<string, number>>();
    for (const l of linhas) {
      const ct = porId.get(l.categoria_id);
      if (!ct) continue;
      const v = valoresCat.get(ct.id) ?? {};
      v[l.mes] = (v[l.mes] ?? 0) + (ct.tipo === 'receita' ? l.valor : -l.valor);
      valoresCat.set(ct.id, v);
    }

    const soma = (vals: Record<string, number>) => meses.reduce((s, m) => s + (vals[m] ?? 0), 0);
    const calculadas = new Map<string, Record<string, number>>();
    const resultado = ESTRUTURA.map((e) => {
      const valores: Record<string, number> = {};
      let detalhes: { id: number; codigo: string; nome: string; valores: Record<string, number>; total: number }[] = [];
      if ('grupo' in e) {
        const doGrupo = categorias.filter((ct) => ct.grupo === e.grupo && valoresCat.has(ct.id));
        detalhes = doGrupo
          .map((ct) => {
            const v = valoresCat.get(ct.id)!;
            return { id: ct.id, codigo: ct.codigo, nome: ct.nome, valores: v, total: soma(v) };
          })
          .sort((a, b) => a.codigo.localeCompare(b.codigo));
        for (const m of meses) valores[m] = detalhes.reduce((s, d) => s + (d.valores[m] ?? 0), 0);
      } else {
        for (const m of meses) valores[m] = e.formula.reduce((s, k) => s + (calculadas.get(k)?.[m] ?? 0), 0);
      }
      calculadas.set(e.chave, valores);
      return { chave: e.chave, rotulo: e.rotulo, total: 'formula' in e, valores, soma: soma(valores), detalhes };
    });

    // Investimentos não entram no resultado; são mostrados à parte.
    const invest = categorias.filter((ct) => ct.grupo === 'investimento' && valoresCat.has(ct.id));
    const investimentos = invest.map((ct) => ({ id: ct.id, codigo: ct.codigo, nome: ct.nome, valores: valoresCat.get(ct.id)!, total: soma(valoresCat.get(ct.id)!) }));

    const receita = calculadas.get('receita_bruta')!;
    return c.json({ de, ate, regime: q.regime, meses, linhas: resultado, investimentos, receita_total: soma(receita) });
  });
