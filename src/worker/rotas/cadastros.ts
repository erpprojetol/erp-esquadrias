import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../tipos';
import { crud, ErroNegocio } from '../lib/crud';
import { exigirPermissao } from '../autenticacao';
import { registrarAuditoria } from '../auditoria';
import { calcularTipologia, type ItemParaCalculo } from '../lib/calculo';
import {
  esquemaCliente,
  esquemaCondicao,
  esquemaPrazo,
  esquemaCor,
  esquemaFornecedor,
  esquemaItensTipologia,
  esquemaLinha,
  esquemaMaterial,
  esquemaTipologia,
} from '../esquemas';

const DOC_DUPLICADO = { documento: 'Já existe um cadastro com este CPF/CNPJ.' };

export const rotasCadastros = new Hono<AppEnv>()
  .route(
    '/clientes',
    crud({
      tabela: 'clientes',
      modulo: 'cadastros',
      schema: esquemaCliente,
      busca: ['x.nome', 'x.nome_fantasia', 'x.documento', 'x.cidade', 'x.telefone', 'x.email'],
      ordem: 'x.nome COLLATE NOCASE',
      unicos: DOC_DUPLICADO,
    }),
  )
  .route(
    '/fornecedores',
    crud({
      tabela: 'fornecedores',
      modulo: 'cadastros',
      schema: esquemaFornecedor,
      busca: ['x.nome', 'x.nome_fantasia', 'x.documento', 'x.categoria', 'x.cidade'],
      ordem: 'x.nome COLLATE NOCASE',
      unicos: DOC_DUPLICADO,
    }),
  )
  .route(
    '/linhas',
    crud({
      tabela: 'linhas',
      modulo: 'cadastros',
      schema: esquemaLinha,
      busca: ['x.nome', 'x.fabricante'],
      ordem: 'x.nome COLLATE NOCASE',
      unicos: { nome: 'Já existe uma linha com este nome.' },
    }),
  )
  .route(
    '/cores',
    crud({
      tabela: 'cores',
      modulo: 'cadastros',
      schema: esquemaCor,
      busca: ['x.nome'],
      ordem: 'x.nome COLLATE NOCASE',
      unicos: { nome: 'Já existe uma cor com este nome.' },
    }),
  )
  .route(
    '/condicoes',
    crud({
      tabela: 'condicoes_pagamento',
      modulo: 'cadastros',
      schema: esquemaCondicao,
      busca: ['x.nome'],
      ordem: 'x.ordem, x.nome COLLATE NOCASE',
      unicos: { nome: 'Já existe uma condição com este nome.' },
    }),
  )
  .route(
    '/prazos',
    crud({
      tabela: 'prazos_entrega',
      modulo: 'cadastros',
      schema: esquemaPrazo,
      busca: ['x.nome'],
      ordem: 'x.ordem, x.dias',
      unicos: { nome: 'Já existe um prazo com este nome.' },
    }),
  )
  .route(
    '/materiais',
    crud({
      tabela: 'materiais',
      modulo: 'cadastros',
      schema: esquemaMaterial,
      busca: ['x.codigo', 'x.descricao', 'x.codigo_fornecedor', 'l.nome', 'f.nome'],
      ordem: 'x.categoria, x.codigo COLLATE NOCASE',
      colunasExtras: 'l.nome AS linha_nome, f.nome AS fornecedor_nome',
      joins: 'LEFT JOIN linhas l ON l.id = x.linha_id LEFT JOIN fornecedores f ON f.id = x.fornecedor_id',
      filtros: { categoria: 'x.categoria', linha_id: 'x.linha_id', material_base: 'x.material_base' },
      unicos: { codigo: 'Já existe um material com este código.' },
    }),
  )
  .route(
    '/tipologias',
    new Hono<AppEnv>()
      .route(
        '/',
        crud({
          tabela: 'tipologias',
          modulo: 'cadastros',
          schema: esquemaTipologia,
          busca: ['x.codigo', 'x.nome', 'l.nome'],
          ordem: 'x.nome COLLATE NOCASE',
          colunasExtras:
            'l.nome AS linha_nome, (SELECT COUNT(*) FROM tipologia_itens ti WHERE ti.tipologia_id = x.id) AS total_itens',
          joins: 'LEFT JOIN linhas l ON l.id = x.linha_id',
          filtros: { linha_id: 'x.linha_id' },
          unicos: { codigo: 'Já existe uma tipologia com este código.' },
        }),
      )
      .route('/', rotasItensTipologia()),
  );

export const SQL_ITENS = `
  SELECT ti.*, m.codigo AS material_codigo, m.descricao AS material_descricao, m.categoria AS material_categoria,
         m.unidade_compra, m.custo_centavos, m.peso_kg_m, m.comprimento_barra_mm, m.ativo AS material_ativo
  FROM tipologia_itens ti JOIN materiais m ON m.id = ti.material_id
  WHERE ti.tipologia_id = ? ORDER BY ti.ordem, ti.id`;

function rotasItensTipologia() {
  return new Hono<AppEnv>()
    .use(exigirPermissao('cadastros'))

    .get('/:id{[0-9]+}/itens', async (c) => {
      const { results } = await c.env.DB.prepare(SQL_ITENS).bind(Number(c.req.param('id'))).all();
      return c.json(results);
    })

    /** Substitui a composição inteira da tipologia (salva tudo ou nada). */
    .put('/:id{[0-9]+}/itens', async (c) => {
      const id = Number(c.req.param('id'));
      const db = c.env.DB;
      const tip = await db.prepare('SELECT id FROM tipologias WHERE id = ?').bind(id).first();
      if (!tip) throw new ErroNegocio(404, 'Tipologia não encontrada.');
      const { itens } = esquemaItensTipologia.parse(await c.req.json());

      const ids = [...new Set(itens.map((i) => i.material_id))];
      if (ids.length) {
        const { results } = await db
          .prepare(`SELECT id FROM materiais WHERE id IN (${ids.map(() => '?').join(',')})`)
          .bind(...ids)
          .all<{ id: number }>();
        if (results.length !== ids.length) throw new ErroNegocio(400, 'Algum material da composição não existe.');
      }

      const antes = (await db.prepare('SELECT * FROM tipologia_itens WHERE tipologia_id = ? ORDER BY ordem').bind(id).all()).results;
      await db.batch([
        db.prepare('DELETE FROM tipologia_itens WHERE tipologia_id = ?').bind(id),
        ...itens.map((i, ordem) =>
          db
            .prepare(
              `INSERT INTO tipologia_itens (tipologia_id, ordem, posicao, material_id, qtd_formula, comprimento_formula, largura_formula, perda_percentual)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(id, ordem, i.posicao, i.material_id, i.qtd_formula, i.comprimento_formula, i.largura_formula, i.perda_percentual),
        ),
        db.prepare("UPDATE tipologias SET atualizado_em = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").bind(id),
        registrarAuditoria(db, c.get('usuario'), c.req.raw, {
          acao: 'alterar_composicao',
          entidade: 'tipologias',
          entidadeId: id,
          antes,
          depois: itens,
        }),
      ]);
      const { results } = await db.prepare(SQL_ITENS).bind(id).all();
      return c.json(results);
    })

    /** Simula o cálculo de materiais e custo para uma medida. */
    .post('/:id{[0-9]+}/calcular', async (c) => {
      const id = Number(c.req.param('id'));
      const { largura, altura } = z
        .object({ largura: z.number().positive().max(100_000), altura: z.number().positive().max(100_000) })
        .parse(await c.req.json());
      const tip = await c.env.DB.prepare('SELECT * FROM tipologias WHERE id = ?').bind(id).first<{
        folhas: number;
        mao_obra_centavos: number;
        largura_min_mm: number | null;
        largura_max_mm: number | null;
        altura_min_mm: number | null;
        altura_max_mm: number | null;
      }>();
      if (!tip) throw new ErroNegocio(404, 'Tipologia não encontrada.');
      const { results } = await c.env.DB.prepare(SQL_ITENS).bind(id).all<ItemParaCalculo>();
      return c.json(calcularTipologia(tip, results, largura, altura));
    });
}
