import { z } from 'zod';
import { documentoValido, normalizarDocumento } from './lib/documentos';
import { validarFormula } from './lib/formula';

/** Texto opcional: string vazia vira null. */
const txt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

const idOpcional = z.coerce
  .number()
  .int()
  .positive()
  .nullish()
  .transform((v) => v ?? null);

const numOpcional = (opts: { positivo?: boolean } = {}) =>
  z
    .union([z.number(), z.literal('')])
    .nullish()
    .transform((v) => (v === '' || v == null ? null : v))
    .refine((v) => v == null || (opts.positivo ? v > 0 : v >= 0), opts.positivo ? 'Deve ser maior que zero' : 'Não pode ser negativo');

const intOpcional = (opts: { positivo?: boolean } = {}) =>
  numOpcional(opts).refine((v) => v == null || Number.isInteger(v), 'Deve ser um número inteiro');

export const UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'] as const;

export const MATERIAIS_BASE = ['aluminio', 'pvc', 'aco', 'madeira', 'vidro', 'outro'] as const;

const camposPessoa = {
  tipo_pessoa: z.enum(['F', 'J']),
  nome: z.string().trim().min(2, 'Informe o nome').max(200),
  nome_fantasia: txt(200),
  documento: z
    .string()
    .nullish()
    .transform((v) => (v ? normalizarDocumento(v) : null)),
  inscricao_estadual: txt(30),
  email: z
    .union([z.email('E-mail inválido').max(200), z.literal('')])
    .nullish()
    .transform((v) => (v ? v.toLowerCase() : null)),
  telefone: txt(30),
  whatsapp: txt(30),
  cep: z
    .string()
    .nullish()
    .transform((v) => (v ? v.replace(/\D/g, '') : null))
    .refine((v) => v == null || v.length === 8, 'CEP deve ter 8 dígitos'),
  logradouro: txt(200),
  numero: txt(20),
  complemento: txt(100),
  bairro: txt(100),
  cidade: txt(100),
  uf: z
    .union([z.enum(UFS), z.literal('')])
    .nullish()
    .transform((v) => (v ? v : null)),
  observacoes: txt(2000),
};

const validarDocumento = <T extends { tipo_pessoa: 'F' | 'J'; documento: string | null }>(d: T, ctx: z.RefinementCtx) => {
  if (d.documento && !documentoValido(d.tipo_pessoa, d.documento)) {
    ctx.addIssue({ code: 'custom', path: ['documento'], message: d.tipo_pessoa === 'F' ? 'CPF inválido' : 'CNPJ inválido' });
  }
};

export const esquemaCliente = z.object(camposPessoa).strict().superRefine(validarDocumento);

export const esquemaFornecedor = z
  .object({ ...camposPessoa, categoria: txt(100), contato: txt(120) })
  .strict()
  .superRefine(validarDocumento);

export const esquemaLinha = z
  .object({
    nome: z.string().trim().min(1, 'Informe o nome').max(100),
    material_base: z.enum(MATERIAIS_BASE),
    fabricante: txt(100),
    observacoes: txt(2000),
  })
  .strict();

export const esquemaCor = z
  .object({
    nome: z.string().trim().min(1, 'Informe o nome').max(100),
    tipo: z.enum(['natural', 'anodizado', 'pintura', 'pvc', 'laminado', 'outro']),
    acrescimo_percentual: z.number().min(0).max(500).default(0),
    observacoes: txt(2000),
  })
  .strict();

export const esquemaMaterial = z
  .object({
    codigo: z.string().trim().min(1, 'Informe o código').max(40),
    descricao: z.string().trim().min(2, 'Informe a descrição').max(200),
    categoria: z.enum(['perfil', 'vidro', 'ferragem', 'acessorio', 'componente', 'insumo', 'servico']),
    material_base: z.enum(MATERIAIS_BASE),
    linha_id: idOpcional,
    fornecedor_id: idOpcional,
    codigo_fornecedor: txt(60),
    unidade_compra: z.enum(['kg', 'barra', 'm', 'm2', 'un', 'par', 'cx', 'kit']),
    custo_centavos: z.number().int().min(0).max(1_000_000_000),
    peso_kg_m: numOpcional({ positivo: true }),
    comprimento_barra_mm: intOpcional({ positivo: true }),
    espessura_mm: numOpcional({ positivo: true }),
    estoque_minimo: numOpcional(),
    observacoes: txt(2000),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (d.unidade_compra === 'barra' && !d.comprimento_barra_mm)
      ctx.addIssue({ code: 'custom', path: ['comprimento_barra_mm'], message: 'Informe o comprimento da barra' });
    if (d.unidade_compra === 'kg' && d.categoria === 'perfil' && !d.peso_kg_m)
      ctx.addIssue({ code: 'custom', path: ['peso_kg_m'], message: 'Informe o peso por metro (kg/m)' });
  });

export const esquemaTipologia = z
  .object({
    codigo: z.string().trim().min(1, 'Informe o código').max(40),
    nome: z.string().trim().min(2, 'Informe o nome').max(200),
    linha_id: idOpcional,
    abertura: z.enum(['correr', 'maxim_ar', 'giro', 'pivotante', 'basculante', 'fixo', 'camarao', 'guilhotina', 'outro']),
    folhas: z.number().int().min(1).max(20),
    largura_min_mm: intOpcional({ positivo: true }),
    largura_max_mm: intOpcional({ positivo: true }),
    altura_min_mm: intOpcional({ positivo: true }),
    altura_max_mm: intOpcional({ positivo: true }),
    mao_obra_centavos: z.number().int().min(0).max(1_000_000_000).default(0),
    observacoes: txt(2000),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (d.largura_min_mm && d.largura_max_mm && d.largura_min_mm > d.largura_max_mm)
      ctx.addIssue({ code: 'custom', path: ['largura_max_mm'], message: 'Máximo menor que o mínimo' });
    if (d.altura_min_mm && d.altura_max_mm && d.altura_min_mm > d.altura_max_mm)
      ctx.addIssue({ code: 'custom', path: ['altura_max_mm'], message: 'Máximo menor que o mínimo' });
  });

const formula = (obrigatoria: boolean) =>
  z
    .string()
    .trim()
    .max(300)
    .nullish()
    .transform((v) => (v ? v : null))
    .superRefine((v, ctx) => {
      if (!v) {
        if (obrigatoria) ctx.addIssue({ code: 'custom', message: 'Informe a fórmula' });
        return;
      }
      const erro = validarFormula(v);
      if (erro) ctx.addIssue({ code: 'custom', message: erro });
    });

export const esquemaItensTipologia = z.object({
  itens: z
    .array(
      z
        .object({
          posicao: txt(100),
          material_id: z.number().int().positive(),
          qtd_formula: formula(true),
          comprimento_formula: formula(false),
          largura_formula: formula(false),
          perda_percentual: z.number().min(0).max(100).default(0),
        })
        .strict(),
    )
    .max(200),
});

export const esquemaCondicao = z
  .object({
    nome: z.string().trim().min(2, 'Informe o nome').max(100),
    modo: z.enum(['parcelado', 'etapas']),
    entrada: z.union([z.boolean(), z.enum(['0', '1'])]).nullish().transform((v) => (v === true || v === '1' ? 1 : 0)),
    entrada_percentual: numOpcional({ positivo: true }).refine((v) => v == null || v < 100, 'Deve ser menor que 100%'),
    parcelas: z.number().int().min(0).max(60).nullish().transform((v) => v ?? 1),
    intervalo_dias: z.number().int().min(1).max(365).nullish().transform((v) => v ?? 30),
    primeira_dias: z.number().int().min(0).max(365).nullish().transform((v) => v ?? 30),
    pct_aprovacao: z.number().min(0).max(100).nullish().transform((v) => v ?? 0),
    pct_entrega: z.number().min(0).max(100).nullish().transform((v) => v ?? 0),
    pct_instalacao: z.number().min(0).max(100).nullish().transform((v) => v ?? 0),
    ordem: z.number().int().min(0).max(1000).nullish().transform((v) => v ?? 0),
    observacoes: txt(1000),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (d.modo === 'etapas') {
      const soma = d.pct_aprovacao + d.pct_entrega + d.pct_instalacao;
      if (Math.abs(soma - 100) > 0.001) ctx.addIssue({ code: 'custom', path: ['pct_instalacao'], message: `Os percentuais somam ${soma}%; devem somar 100%` });
    } else if (!d.entrada && d.parcelas === 0) {
      ctx.addIssue({ code: 'custom', path: ['parcelas'], message: 'Informe ao menos uma parcela ou marque entrada' });
    }
  });

export const esquemaPrazo = z
  .object({
    nome: z.string().trim().min(2, 'Informe o nome').max(100),
    dias: z.number().int().min(0).max(730),
    tipo_dias: z.enum(['uteis', 'corridos']),
    a_partir: z.enum(['aprovacao', 'medicao']),
    ordem: z.number().int().min(0).max(1000).nullish().transform((v) => v ?? 0),
    observacoes: txt(1000),
  })
  .strict();
