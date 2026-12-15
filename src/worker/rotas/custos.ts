import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../tipos';
import { exigirPermissao } from '../autenticacao';
import { ErroNegocio } from '../lib/crud';
import { lerConfiguracoes } from './configuracoes';

/**
 * Custo por pedido: compara o custo ORÇADO (composição das tipologias, congelada
 * na aprovação) com o REALIZADO (contas a pagar ligadas ao pedido).
 */

export const LINHAS_CUSTO = [
  { chave: 'perfis', rotulo: 'Perfis (incl. pintura/anodização)' },
  { chave: 'vidros', rotulo: 'Vidros' },
  { chave: 'ferragens', rotulo: 'Ferragens e acessórios' },
  { chave: 'insumos', rotulo: 'Insumos e frete' },
  { chave: 'mao_obra', rotulo: 'Mão de obra e instalação' },
  { chave: 'obra', rotulo: 'Despesas de obra' },
  { chave: 'comissoes', rotulo: 'Comissões' },
  { chave: 'avulsos', rotulo: 'Itens avulsos (custo informado)' },
  { chave: 'outros', rotulo: 'Outros' },
] as const;

type Linha = (typeof LINHAS_CUSTO)[number]['chave'];

/** Categoria do material (composição) → linha de custo. */
const DE_MATERIAL: Record<string, Linha> = {
  perfil: 'perfis',
  vidro: 'vidros',
  ferragem: 'ferragens',
  acessorio: 'ferragens',
  componente: 'ferragens',
  insumo: 'insumos',
  servico: 'mao_obra',
};

interface ItemOrc {
  quantidade: number;
  tipologia_id: number | null;
  custo_unit_centavos: number;
  calculo_json: string | null;
}

/** Quebra o custo orçado de cada item pelas linhas de custo. */
export function custoOrcadoPorLinha(itens: ItemOrc[]): Record<Linha, number> {
  const r = Object.fromEntries(LINHAS_CUSTO.map((l) => [l.chave, 0])) as Record<Linha, number>;
  for (const it of itens) {
    if (!it.tipologia_id || !it.calculo_json) {
      r.avulsos += it.custo_unit_centavos * it.quantidade;
      continue;
    }
    const calc = JSON.parse(it.calculo_json) as {
      itens: { material_categoria?: string; custo_centavos: number }[];
      mao_obra_centavos: number;
      acrescimo_cor_centavos?: number;
      total_centavos: number;
    };
    let soma = 0;
    for (const c of calc.itens) {
      r[DE_MATERIAL[c.material_categoria ?? ''] ?? 'outros'] += c.custo_centavos * it.quantidade;
      soma += c.custo_centavos;
    }
    r.perfis += (calc.acrescimo_cor_centavos ?? 0) * it.quantidade;
    r.mao_obra += calc.mao_obra_centavos * it.quantidade;
    soma += (calc.acrescimo_cor_centavos ?? 0) + calc.mao_obra_centavos;
    // Preço de custo ajustado manualmente (raro): diferença vai para "outros".
    r.outros += (it.custo_unit_centavos - soma) * it.quantidade;
  }
  return r;
}

const SQL_RESUMO = `
  SELECT p.id, printf('%04d/%d', p.seq, p.ano) AS numero, p.status, p.obra_nome, p.previsao_entrega, p.criado_em,
         p.valor_total_centavos, p.custo_orcado_centavos, c.nome AS cliente_nome,
         COALESCE((SELECT SUM(l.valor_centavos) FROM lancamentos l WHERE l.pedido_id = p.id AND l.tipo = 'pagar' AND l.cancelado = 0), 0) AS custo_compras_centavos,
         COALESCE((SELECT SUM(pc.valor_total_centavos) FROM producao_custos pc WHERE pc.pedido_id = p.id AND pc.removido = 0), 0) AS custo_producao_centavos,
         COALESCE((SELECT SUM(l.valor_centavos) FROM lancamentos l WHERE l.pedido_id = p.id AND l.tipo = 'pagar' AND l.cancelado = 0), 0)
         + COALESCE((SELECT SUM(pc.valor_total_centavos) FROM producao_custos pc WHERE pc.pedido_id = p.id AND pc.removido = 0), 0) AS custo_realizado_centavos,
         COALESCE((SELECT SUM(b.valor_centavos) FROM baixas b JOIN lancamentos l ON l.id = b.lancamento_id
                   WHERE l.pedido_id = p.id AND l.tipo = 'receber' AND b.estornado = 0), 0) AS recebido_centavos
  FROM pedidos p JOIN clientes c ON c.id = p.cliente_id`;

const pct = (parte: number, todo: number) => (todo ? Math.round((parte / todo) * 1000) / 10 : 0);

export const rotasCustos = new Hono<AppEnv>()
  .use(exigirPermissao('custos'))

  .get('/pedidos', async (c) => {
    const q = z.object({ situacao: z.enum(['abertos', 'concluidos', 'todos']).default('todos') }).parse(c.req.query());
    const where =
      q.situacao === 'abertos' ? "WHERE p.status NOT IN ('concluido', 'cancelado')" : q.situacao === 'concluidos' ? "WHERE p.status = 'concluido'" : "WHERE p.status <> 'cancelado'";
    const cfg = await lerConfiguracoes(c.env.DB);
    const aliquota = Number(cfg.aliquota_impostos || 0);
    const { results } = await c.env.DB.prepare(`${SQL_RESUMO} ${where} ORDER BY p.id DESC LIMIT 500`).all<any>();
    return c.json({
      aliquota_impostos: aliquota,
      pedidos: results.map((p) => {
        const impostos = Math.round((p.valor_total_centavos * aliquota) / 100);
        const margemOrc = p.valor_total_centavos - p.custo_orcado_centavos - impostos;
        const custoAtual = Math.max(p.custo_realizado_centavos, 0);
        const margemReal = p.valor_total_centavos - custoAtual - impostos;
        return {
          ...p,
          impostos_estimados_centavos: impostos,
          margem_orcada_centavos: margemOrc,
          margem_orcada_percentual: pct(margemOrc, p.valor_total_centavos),
          margem_real_centavos: margemReal,
          margem_real_percentual: pct(margemReal, p.valor_total_centavos),
          consumo_percentual: pct(p.custo_realizado_centavos, p.custo_orcado_centavos),
        };
      }),
    });
  })

  .get('/pedidos/:id{[0-9]+}', async (c) => {
    const id = Number(c.req.param('id'));
    const db = c.env.DB;
    const p = await db.prepare(`${SQL_RESUMO} WHERE p.id = ?`).bind(id).first<any>();
    if (!p) throw new ErroNegocio(404, 'Pedido não encontrado.');
    const cfg = await lerConfiguracoes(db);
    const aliquota = Number(cfg.aliquota_impostos || 0);
    const [{ results: itens }, { results: despesas }, { results: apontamentos }] = await Promise.all([
      db.prepare('SELECT quantidade, tipologia_id, custo_unit_centavos, calculo_json FROM orcamento_itens WHERE orcamento_id = (SELECT orcamento_id FROM pedidos WHERE id = ?)').bind(id).all<ItemOrc>(),
      db
        .prepare(
          `SELECT l.id, l.descricao, l.valor_centavos, l.pago_centavos, l.situacao, l.vencimento, l.competencia, l.documento,
                  pc.nome AS categoria_nome, COALESCE(pc.linha_custo, 'outros') AS linha, f.nome AS fornecedor_nome
           FROM v_lancamentos l LEFT JOIN plano_contas pc ON pc.id = l.categoria_id LEFT JOIN fornecedores f ON f.id = l.fornecedor_id
           WHERE l.pedido_id = ? AND l.tipo = 'pagar' AND l.cancelado = 0 ORDER BY l.competencia, l.id`,
        )
        .bind(id)
        .all<any>(),
      db
        .prepare("SELECT * FROM producao_custos WHERE pedido_id = ? AND removido = 0 ORDER BY data DESC, id DESC")
        .bind(id)
        .all<any>(),
    ]);
    const orcado = custoOrcadoPorLinha(itens);
    const linhas = LINHAS_CUSTO.map((l) => {
      const ds = despesas.filter((d) => d.linha === l.chave);
      const compras = ds.reduce((s, d) => s + d.valor_centavos, 0);
      const producao = apontamentos.filter((a) => a.linha_custo === l.chave).reduce((s, a) => s + a.valor_total_centavos, 0);
      const realizado = compras + producao;
      return {
        ...l,
        orcado_centavos: orcado[l.chave],
        compras_centavos: compras,
        producao_centavos: producao,
        realizado_centavos: realizado,
        pago_centavos: ds.reduce((s, d) => s + d.pago_centavos, 0),
        diferenca_centavos: realizado - orcado[l.chave],
      };
    }).filter((l) => l.orcado_centavos || l.realizado_centavos);
    const impostos = Math.round((p.valor_total_centavos * aliquota) / 100);
    return c.json({
      ...p,
      aliquota_impostos: aliquota,
      impostos_estimados_centavos: impostos,
      margem_orcada_centavos: p.valor_total_centavos - p.custo_orcado_centavos - impostos,
      margem_real_centavos: p.valor_total_centavos - p.custo_realizado_centavos - impostos,
      linhas,
      despesas,
      apontamentos,
    });
  });
