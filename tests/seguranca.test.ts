import { describe, expect, it } from 'vitest';
import { emailDoAccess, origemValida } from '../src/worker/autenticacao';
import { gerarHash, senhaProvisoria, validarForcaSenha, verificarSenha } from '../src/worker/lib/senha';
import { pode } from '../src/worker/permissoes';
import type { Env } from '../src/worker/tipos';

describe('senhas', () => {
  it('gera hash com sal e confere só a senha certa', async () => {
    const h1 = await gerarHash('Janela2026', 1000);
    const h2 = await gerarHash('Janela2026', 1000);
    expect(h1).not.toBe(h2); // sal diferente
    expect(h1.startsWith('pbkdf2_sha256$1000$')).toBe(true);
    expect((await verificarSenha('Janela2026', h1)).ok).toBe(true);
    expect((await verificarSenha('janela2026', h1)).ok).toBe(false);
    expect((await verificarSenha('qualquer', null)).ok).toBe(false);
  });
  it('exige senha minimamente forte', () => {
    expect(validarForcaSenha('curta1')).toMatch(/8 caracteres/);
    expect(validarForcaSenha('somenteletras')).toMatch(/letras e números/);
    expect(validarForcaSenha('12345678')).not.toBeNull();
    expect(validarForcaSenha('Esquadria2026')).toBeNull();
  });
  it('senha provisória é forte e sem caracteres ambíguos', () => {
    for (let i = 0; i < 50; i++) {
      const s = senhaProvisoria();
      expect(s).toHaveLength(10);
      expect(validarForcaSenha(s)).toBeNull();
      expect(s).not.toMatch(/[0O1lI]/);
    }
  });
});

describe('Cloudflare Access (opcional)', () => {
  const env = { ACCESS_TEAM_DOMAIN: 'https://exemplo.cloudflareaccess.com', ACCESS_AUD: 'aud' } as Env;
  it('sem token, não identifica ninguém', async () => {
    expect(await emailDoAccess(env, new Request('https://erp.com/api/auth/estado'))).toBeNull();
  });
  it('token falso é recusado', async () => {
    const req = new Request('https://erp.com/api/auth/estado', { headers: { 'Cf-Access-Jwt-Assertion': 'eyJhbGciOiJub25lIn0.eyJlbWFpbCI6InhAeC5jb20ifQ.' } });
    expect(await emailDoAccess(env, req)).toBeNull();
  });
});

describe('proteção CSRF', () => {
  it('exige Origin do próprio site para alterar dados', () => {
    const url = 'https://erp.empresa.com.br/api/usuarios';
    expect(origemValida(new Request(url))).toBe(true);
    expect(origemValida(new Request(url, { method: 'POST' }))).toBe(false);
    expect(origemValida(new Request(url, { method: 'POST', headers: { Origin: 'https://site-malicioso.com' } }))).toBe(false);
    expect(origemValida(new Request(url, { method: 'POST', headers: { Origin: 'https://erp.empresa.com.br' } }))).toBe(true);
  });
});

describe('perfis', () => {
  it('aplica leitura e escrita por módulo', () => {
    expect(pode('admin', 'usuarios', true)).toBe(true);
    expect(pode('financeiro', 'usuarios', false)).toBe(false);
    expect(pode('financeiro', 'pedidos', false)).toBe(true);
    expect(pode('financeiro', 'pedidos', true)).toBe(false);
    expect(pode('comercial', 'dre', false)).toBe(false);
  });
});
