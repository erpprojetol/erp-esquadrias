# Projetol ERP

ERP da Projetol, empresa de esquadrias: pedidos, contas a pagar e receber, custo por pedido e DRE.
Roda inteiro no Cloudflare (Workers + banco D1) e é publicado automaticamente a cada push no GitHub.

**Todas as 6 etapas do plano inicial estão prontas.**

1. ✅ Estrutura, login seguro, perfis de acesso e auditoria
2. ✅ Cadastros: clientes, fornecedores, linhas, cores, materiais e tipologias (com fórmulas e simulador de custo)
3. ✅ Orçamentos (margem sobre custo, acréscimo de cor, desconto, revisões, proposta em PDF) e pedidos (parcelas por etapa, painel por etapa, linha do tempo)
   - Condições de pagamento e prazos de entrega selecionáveis: as parcelas e a previsão de entrega são geradas automaticamente
4. ✅ Financeiro: contas a pagar e receber (parcelas dos pedidos entram sozinhas), parcelamento e despesas fixas, baixas parciais com juros/desconto, estorno, contas bancárias, transferências, extrato com conciliação, plano de contas, centros de custo e fluxo de caixa previsto × realizado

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

## Publicação

O repositório está conectado ao **Cloudflare Workers Builds**. Cada push na branch `main` faz o build e publica sozinho.
O GitHub Actions só roda os testes.

### 1. Criar o banco de dados (uma vez)

No painel do Cloudflare: **Storage & databases → D1 → Create database**, com o nome `erp-esquadrias`.
O **Database ID** fica em `wrangler.jsonc` (já configurado).

### 2. Comando de deploy (uma vez)

Em **Workers & Pages → erp-esquadrias → Settings → Build**, configure:

| Campo | Valor |
|---|---|
| Build command | `npm run build` |
| Deploy command | `npm run deploy:cloudflare` |

O `deploy:cloudflare` aplica as migrações do banco antes de publicar. Se o deploy falhar por falta de permissão no D1, edite o **build token** e inclua a permissão **D1: Edit**.

### 3. Configurar o Cloudflare Access

Enquanto o Access não estiver configurado, o sistema **recusa todo acesso**. Isso é proposital.

No painel do Cloudflare, abra **Zero Trust**. Na primeira vez ele pede um nome de equipe: escolha, por exemplo, `projetol`.

1. Vá em **Access → Applications → Add an application → Self-hosted**.
2. Em domínio, coloque o endereço do Worker (`erp-esquadrias.SEU-USUARIO.workers.dev`) ou o seu domínio próprio.
3. Crie uma política **Allow** com a regra **Emails** e coloque o seu e-mail.
4. Salve e copie o **Application Audience (AUD) Tag**.

> Atalho: a aba **Access** da página do Worker também permite ativar o Access direto no endereço `workers.dev`.

### 4. Preencher as variáveis

Em `wrangler.jsonc`, dentro de `vars`:

```jsonc
"ACCESS_TEAM_DOMAIN": "https://projetol.cloudflareaccess.com",
"ACCESS_AUD": "cole-aqui-o-AUD-tag",
"ADMIN_EMAIL": "seu-email@suaempresa.com.br"
```

Depois do push, acesse o endereço. Você faz o login pelo Access e, **no primeiro acesso, vira administrador automaticamente**. Isso só acontece enquanto não há nenhum usuário cadastrado.

### Publicar manualmente (opcional)

```bash
npm install
npx wrangler login
npm run deploy
```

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
public/marca/        Logo Projetol em vetor (SVG): versões branca, escura e ícone
tests/               Testes automáticos
```

## Tipologias e fórmulas

Cada tipologia tem uma composição: a lista de perfis, vidros, ferragens e acessórios, com fórmulas de quantidade e medidas.

- Variáveis: `L` (largura em mm), `A` (altura em mm) e `F` (número de folhas)
- Operações: `+ - * /` e parênteses; decimais com ponto
- Funções: `teto()`, `piso()`, `arred(x, casas)`, `min()`, `max()`, `abs()`

O consumo é calculado na unidade de compra do material:

| Unidade | Consumo |
|---|---|
| kg | peças × comprimento × peso por metro |
| barra | peças × comprimento ÷ comprimento da barra (estimativa, antes do plano de corte) |
| m | peças × comprimento |
| m² | peças × largura × altura |
| un, par, kit, cx | peças |

A perda (%) é aplicada sobre o consumo. As fórmulas são avaliadas por um interpretador próprio, que só aceita matemática (nunca `eval`).

5. ✅ Custo por pedido: orçado (composição congelada na aprovação) × realizado (contas a pagar ligadas ao pedido), por tipo de custo, com margem real e impostos estimados
6. ✅ DRE gerencial: competência ou caixa, mês a mês, detalhe por categoria, filtro por centro de custo e por pedido

## Próximos passos

Ideias levantadas a partir de outros ERPs do setor:
- Obras e instalação: ordem de serviço, agenda de equipes, check-in, fotos e despesas de deslocamento com comprovante
- Produção: plano de corte com aproveitamento de barras e retalhos, beneficiamento terceirizado (pintura, têmpera)
- Estoque e compras: estoque por obra, alerta de mínimo, pedido de compra a partir da lista de materiais
- Portal do cliente para aprovar a proposta por link
- Importação de cadastros por planilha (Excel/CSV) e do extrato bancário (OFX) para conciliar automaticamente
