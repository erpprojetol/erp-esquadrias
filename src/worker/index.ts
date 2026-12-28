import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { z, ZodError } from 'zod';
import type { AppEnv } from './tipos';
import { ErroAcesso, exigirLogin, origemValida } from './autenticacao';
import { rotasAuth } from './rotas/auth';
import { PERFIS, permissoesDe } from './permissoes';
import { rotasUsuarios } from './rotas/usuarios';
import { rotasAuditoria } from './rotas/auditoria';
import { rotasCadastros } from './rotas/cadastros';
import { rotasOrcamentos } from './rotas/orcamentos';
import { rotasPedidos } from './rotas/pedidos';
import { rotasConfiguracoes } from './rotas/configuracoes';
import { rotasFinanceiro } from './rotas/financeiro';
import { rotasCustos } from './rotas/custos';
import { rotasDre } from './rotas/dre';
import { rotasBusca } from './rotas/busca';
import { rotasApontamentos } from './rotas/apontamentos';
import { rotasPublico } from './rotas/publico';
import { rotasComissoes } from './rotas/comissoes';
import { rotasExtrato } from './rotas/extrato';
import { rotasVendas } from './rotas/vendas';
import { rotasLixeira } from './rotas/lixeira';
import { rotasFuncionarios } from './rotas/funcionarios';
import { rotasRelatorios } from './rotas/relatorios';
import { ErroNegocio } from './lib/crud';

z.config(z.locales.ptBR()); // mensagens de validação em português

const api = new Hono<AppEnv>().basePath('/api');

api.use(secureHeaders());
api.use(async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store'); // dados do ERP nunca ficam em cache
});

// Público: só diz se o serviço está no ar, sem nenhum dado.
api.get('/saude', (c) => c.json({ ok: true }));

api.use(async (c, next) => {
  if (!origemValida(c.req.raw)) throw new ErroAcesso(403, 'Origem da requisição não permitida.');
  await next();
});
api.route('/auth', rotasAuth);
// Página pública da proposta (cliente aprova pelo link, sem login).
api.route('/publico', rotasPublico);
api.use(exigirLogin);

api.get('/eu', (c) => {
  const u = c.get('usuario');
  return c.json({
    usuario: { id: u.id, email: u.email, nome: u.nome, perfil: u.perfil },
    trocar_senha: !!u.trocar_senha,
    mostrar_tutorial: !u.tutorial_visto,
    novidades_vistas: (u as any).novidades_vistas ?? null,
    perfilRotulo: PERFIS[u.perfil].rotulo,
    permissoes: permissoesDe(u.perfil),
  });
});

/** Marca o tutorial de boas-vindas como visto (só para o próprio usuário). */
/** Marca o aviso de novidades como visto (versão = data das novidades). */
api.post('/eu/novidades', async (c) => {
  const { versao } = z.object({ versao: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(await c.req.json());
  await c.env.DB.prepare('UPDATE usuarios SET novidades_vistas = ? WHERE id = ?').bind(versao, c.get('usuario').id).run();
  return c.json({ ok: true });
});

api.post('/eu/tutorial', async (c) => {
  await c.env.DB.prepare('UPDATE usuarios SET tutorial_visto = 1 WHERE id = ?').bind(c.get('usuario').id).run();
  return c.json({ ok: true });
});

api.route('/usuarios', rotasUsuarios);
api.route('/auditoria', rotasAuditoria);
api.route('/cadastros', rotasCadastros);
api.route('/orcamentos', rotasOrcamentos);
api.route('/pedidos', rotasPedidos);
api.route('/configuracoes', rotasConfiguracoes);
api.route('/financeiro', rotasFinanceiro);
api.route('/custos/apontamentos', rotasApontamentos);
api.route('/comissoes', rotasComissoes);
api.route('/extrato', rotasExtrato);
api.route('/vendas', rotasVendas);
api.route('/lixeira', rotasLixeira);
api.route('/funcionarios', rotasFuncionarios);
api.route('/relatorios', rotasRelatorios);
api.route('/custos', rotasCustos);
api.route('/dre', rotasDre);
api.route('/busca', rotasBusca);

api.notFound((c) => c.json({ erro: 'Rota não encontrada.' }, 404));

api.onError((err, c) => {
  if (err instanceof ErroAcesso) return c.json({ erro: err.message, codigo: err.codigo }, err.status);
  if (err instanceof ErroNegocio) return c.json({ erro: err.message }, err.status);
  if (err instanceof ZodError) {
    return c.json({ erro: 'Dados inválidos. Corrija os campos marcados.', detalhes: err.issues.map((i) => ({ campo: i.path.join('.'), mensagem: i.message })) }, 400);
  }
  if (err instanceof SyntaxError) return c.json({ erro: 'JSON inválido.' }, 400);
  console.error(err);
  // Nunca expor detalhes internos ao navegador.
  return c.json({ erro: 'Erro interno. Tente novamente.' }, 500);
});

export default api;
