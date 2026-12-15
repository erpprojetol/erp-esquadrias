import { describe, expect, it } from 'vitest';
import { ehDesenvolvimentoLocal, emailAutenticado, origemValida, ErroAcesso } from '../src/worker/autenticacao';
import { pode } from '../src/worker/permissoes';
import type { Env } from '../src/worker/tipos';

const envProducao = {
  AMBIENTE: 'producao',
  ACCESS_TEAM_DOMAIN: 'https://exemplo.cloudflareaccess.com',
  ACCESS_AUD: 'aud-teste',
  ADMIN_EMAIL: 'dono@exemplo.com',
} as Env;

describe('atalho de desenvolvimento', () => {
  it('só vale em localhost com AMBIENTE=desenvolvimento', () => {
    const dev = { AMBIENTE: 'desenvolvimento', DEV_EMAIL: 'a@b.com' };
    expect(ehDesenvolvimentoLocal(dev, new URL('http://localhost:8787/api/eu'))).toBe(true);
    expect(ehDesenvolvimentoLocal(dev, new URL('https://erp.empresa.com.br/api/eu'))).toBe(false);
    expect(ehDesenvolvimentoLocal({ ...dev, AMBIENTE: 'producao' }, new URL('http://localhost/api'))).toBe(false);
    expect(ehDesenvolvimentoLocal({ AMBIENTE: 'desenvolvimento' }, new URL('http://localhost/api'))).toBe(false);
  });
});

describe('autenticação em produção', () => {
  it('recusa requisição sem token do Cloudflare Access', async () => {
    const req = new Request('https://erp.empresa.com.br/api/eu');
    await expect(emailAutenticado(envProducao, req)).rejects.toMatchObject({ status: 401 });
  });

  it('recusa token falso', async () => {
    const req = new Request('https://erp.empresa.com.br/api/eu', {
      headers: { 'Cf-Access-Jwt-Assertion': 'eyJhbGciOiJub25lIn0.eyJlbWFpbCI6InhAeC5jb20ifQ.' },
    });
    await expect(emailAutenticado(envProducao, req)).rejects.toBeInstanceOf(ErroAcesso);
  });

  it('falha fechada quando o Access não está configurado', async () => {
    const req = new Request('https://erp.empresa.com.br/api/eu');
    await expect(emailAutenticado({ ...envProducao, ACCESS_AUD: '' }, req)).rejects.toMatchObject({ status: 500 });
  });

  it('ignora DEV_EMAIL fora do localhost', async () => {
    const env = { ...envProducao, AMBIENTE: 'desenvolvimento', DEV_EMAIL: 'invasor@x.com' };
    const req = new Request('https://erp.empresa.com.br/api/eu');
    await expect(emailAutenticado(env, req)).rejects.toMatchObject({ status: 401 });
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
