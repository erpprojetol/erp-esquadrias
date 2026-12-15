# ERP Esquadrias

ERP para empresa de esquadrias: pedidos, contas a pagar e receber, custo por pedido e DRE.
Roda inteiro no Cloudflare (Workers + banco D1) e é publicado automaticamente a cada push no GitHub.

**Etapa atual: 1 de 6.** Estrutura, login seguro, perfis de acesso e auditoria.

---

## Como a segurança funciona

| Camada | O que faz |
|---|---|
| **Cloudflare Access** | Bloqueia o site inteiro antes de chegar ao ERP. Só e-mails autorizados passam (login por código enviado ao e-mail ou Google). |
| **Validação do token no servidor** | Cada chamada à API confere a assinatura do token do Access, a equipe e a aplicação. Sem token válido, nada é respondido, mesmo se alguém achar outro endereço do Worker. |
| **Falha fechada** | Se o Access não estiver configurado, o sistema recusa tudo em vez de ficar aberto. |
| **Cadastro de usuários** | Ter acesso pelo Access não basta: o e-mail precisa estar cadastrado e ativo no ERP. |
| **Perfis** | Administrador, Financeiro, Comercial e Produção, com leitura ou escrita por módulo (`src/worker/permissoes.ts`). |
| **Proteção CSRF** | Requisições que alteram dados só são aceitas quando vêm do próprio site. |
| **Validação de dados** | Todo dado recebido é validado no servidor antes de ir para o banco. |
| **Auditoria** | Toda alteração grava quem, quando, IP, e os dados antes e depois. O banco impede que a auditoria seja alterada ou apagada. |
| **Cabeçalhos de segurança** | CSP rígido, bloqueio de iframes, HSTS, sem cache de dados, sem indexação em buscadores. |

---

## Publicar pela primeira vez

Você vai precisar de uma conta no **GitHub** e outra no **Cloudflare** (o plano gratuito serve) e do **Node.js 22** instalado no computador.

### 1. Instalar e criar o banco

```bash
npm install
npx wrangler login
npx wrangler d1 create erp-esquadrias
```

O último comando mostra um `database_id`. Copie esse valor para `wrangler.jsonc`, no lugar de `00000000-0000-0000-0000-000000000000`.

### 2. Publicar uma primeira vez

```bash
npm run deploy
```

Ao final aparece o endereço do sistema, algo como `https://erp-esquadrias.SEU-USUARIO.workers.dev`.
Nesse momento ele ainda **recusa todo acesso**, porque o Access não está configurado. Isso é proposital.

### 3. Configurar o Cloudflare Access

No painel do Cloudflare, abra **Zero Trust**. Na primeira vez ele pede um nome de equipe: escolha, por exemplo, `minhaempresa`.

1. Vá em **Access → Applications → Add an application → Self-hosted**.
2. Em domínio, coloque o endereço do passo 2 (ou o seu domínio próprio, se configurar um).
3. Crie uma política **Allow** com a regra **Emails** e coloque o seu e-mail.
4. Salve e copie o **Application Audience (AUD) Tag** da aplicação.

> Atalho: em **Workers & Pages → erp-esquadrias → Settings → Domains & Routes**, o Cloudflare também oferece ativar o Access direto no endereço `workers.dev`.

### 4. Preencher as variáveis

Em `wrangler.jsonc`, dentro de `vars`:

```jsonc
"ACCESS_TEAM_DOMAIN": "https://minhaempresa.cloudflareaccess.com",
"ACCESS_AUD": "cole-aqui-o-AUD-tag",
"ADMIN_EMAIL": "seu-email@suaempresa.com.br"
```

Publique de novo (`npm run deploy`) e acesse o endereço. Você faz o login pelo Access e, **no primeiro acesso, vira administrador automaticamente**. Isso só acontece enquanto não há nenhum usuário cadastrado.

### 5. Colocar no GitHub com publicação automática

1. Crie um repositório **privado** no GitHub e envie o projeto (`git init`, `git add .`, `git commit`, `git push`).
2. No Cloudflare, crie um token em **My Profile → API Tokens → Create Token**, usando o modelo **Edit Cloudflare Workers**, e inclua a permissão **D1: Edit**.
3. No GitHub, em **Settings → Secrets and variables → Actions**, crie:
   - `CLOUDFLARE_API_TOKEN`: o token do item anterior
   - `CLOUDFLARE_ACCOUNT_ID`: aparece na página inicial do painel do Cloudflare

A partir daí, cada push na branch `main` roda os testes e, se passarem, aplica as migrações do banco e publica.

---

## Adicionar outra pessoa no futuro

1. Em **Usuários**, no ERP, cadastre o e-mail e escolha o perfil.
2. No Zero Trust, inclua o mesmo e-mail na política da aplicação.

Para tirar o acesso, desative a pessoa no ERP e remova o e-mail do Access.

---

## Desenvolvimento local

```bash
cp .dev.vars.example .dev.vars   # ajuste o e-mail
npm run db:migrar:local
npm run dev                      # http://localhost:8787
```

Localmente, o login do Access é simulado com o `DEV_EMAIL`. Esse atalho só funciona em `localhost`, com `AMBIENTE=desenvolvimento`. Em produção ele é ignorado.

Para editar telas com recarga automática, rode `npm run dev` num terminal e `npm run dev:front` em outro (http://localhost:5173).

| Comando | Para quê |
|---|---|
| `npm test` | Testes automáticos de segurança e permissões |
| `npm run typecheck` | Verifica erros de tipo |
| `npm run build` | Gera o frontend em `dist/` |
| `npm run deploy` | Publica manualmente (migrações + Worker) |

## Backups

O D1 tem **Time Travel**, que permite restaurar o banco a um momento anterior:

```bash
npx wrangler d1 time-travel info erp-esquadrias
npx wrangler d1 time-travel restore erp-esquadrias --timestamp=2026-12-15T10:00:00Z
```

Para uma cópia extra fora do Cloudflare: `npx wrangler d1 export erp-esquadrias --remote --output=backup.sql`.

---

## Estrutura

```
migrations/          Estrutura do banco (uma migração por etapa)
src/worker/          API (servidor): autenticação, permissões, rotas
src/client/          Telas (React)
public/_headers      Cabeçalhos de segurança das páginas
tests/               Testes automáticos
```

## Próximas etapas

2. Cadastros: clientes, fornecedores, materiais e tipologias
3. Orçamentos e pedidos, com parcelas
4. Contas a pagar e receber, plano de contas e centros de custo
5. Custo por pedido (orçado × realizado)
6. DRE gerencial e por pedido
