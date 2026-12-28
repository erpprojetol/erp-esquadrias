# Projetol ERP

ERP da Projetol, empresa de esquadrias: pedidos, contas a pagar e receber, custo por pedido e DRE.
Roda inteiro no Cloudflare (Workers + banco D1) e é publicado automaticamente a cada push no GitHub.

**Todas as 6 etapas do plano inicial estão prontas.**

1. ✅ Estrutura, login seguro, perfis de acesso e auditoria
2. ✅ Cadastros: clientes, fornecedores, linhas, cores, materiais e tipologias (com fórmulas e simulador de custo)
3. ✅ Orçamentos (margem sobre custo, acréscimo de cor, desconto, revisões, proposta em PDF) e pedidos (parcelas por etapa, painel por etapa, linha do tempo)
   - Condições de pagamento e prazos de entrega selecionáveis: as parcelas e a previsão de entrega são geradas automaticamente
4. ✅ Financeiro: contas a pagar e receber (parcelas dos pedidos entram sozinhas), parcelamento e despesas fixas, baixas parciais com juros/desconto, estorno, contas bancárias, transferências, extrato com conciliação, plano de contas, centros de custo e fluxo de caixa previsto × realizado
5. ✅ Custo por pedido: orçado (composição congelada na aprovação) × realizado (custos da produção + contas a pagar ligadas ao pedido), por tipo de custo, com margem real e impostos estimados
   - **Custos da produção**: lançamento do consumo de cada pedido (material do cadastro ou item avulso, quantidade, unidade, valor). Perfis podem ser lançados em metros, barras ou kg — o sistema converte pelo peso (kg/m) ou comprimento da barra. Entra no custo real do pedido, **não** na DRE (a compra já entra pelo contas a pagar). Para não contar duas vezes: compra específica da obra → contas a pagar com o pedido; material do estoque/compra geral → custos da produção.
6. ✅ DRE gerencial: competência ou caixa, mês a mês, detalhe por categoria, filtro por centro de custo e por pedido

---

## Como a segurança funciona

| Camada | O que faz |
|---|---|
| **Login com e-mail e senha** | Cada pessoa tem o próprio acesso. Senhas guardadas só como hash PBKDF2-SHA256 com sal (nunca em texto). |
| **Sessão em cookie seguro** | Cookie `__Host-` HttpOnly, Secure e SameSite; expira após 12h sem uso e no máximo 7 dias. Sair encerra a sessão no servidor. |
| **Proteção contra força bruta** | 5 senhas erradas para o mesmo e-mail (ou 30 do mesmo IP) bloqueiam por 15 minutos. |
| **Senha provisória** | O administrador cria o usuário (ou gera nova senha) e a pessoa é obrigada a trocar no primeiro acesso. |
| **Perfis** | Administrador, Financeiro, Comercial e Produção, com leitura ou escrita por módulo (`src/worker/permissoes.ts`). |
| **Proteção CSRF** | Requisições que alteram dados só são aceitas quando vêm do próprio site. |
| **Validação de dados** | Todo dado recebido é validado no servidor antes de ir para o banco. |
| **Auditoria** | Toda alteração (e cada login) grava quem, quando, IP, e os dados antes e depois. O banco impede que a auditoria seja alterada ou apagada. |
| **Cabeçalhos de segurança** | CSP rígido, bloqueio de iframes, HSTS, sem cache de dados, sem indexação em buscadores. |

### Passar do Cloudflare Access para o login próprio (uma vez)

1. Com o Access ainda ligado, abra o sistema: ele pede para **criar a sua senha** (o Access confirma que é você).
   Se o banco estiver vazio, aparece **Primeiro acesso**, que só aceita o e-mail de `ADMIN_EMAIL`.
2. No Cloudflare, em **Workers & Pages → erp-esquadrias → Access**, **desative o Access**.
3. Pronto: qualquer pessoa cadastrada em **Configurações → Usuários** entra com e-mail e senha.

> As senhas usam 60.000 iterações de PBKDF2 para caber no limite de processamento do plano gratuito do Workers.
> No plano pago, aumente `ITERACOES_PADRAO` em `src/worker/lib/senha.ts`: cada senha é regravada no próximo login.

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

### 3. (Opcional) Cloudflare Access

O sistema tem login próprio. O Access só é usado, se estiver ligado, para o administrador atual criar a senha (veja acima).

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

Sem nenhum usuário no banco, a tela de **Primeiro acesso** cria o administrador com o e-mail de `ADMIN_EMAIL`.

### Publicar manualmente (opcional)

```bash
npm install
npx wrangler login
npm run deploy
```

---

## Adicionar outra pessoa

Em **Configurações → Usuários → Novo usuário**: informe nome, e-mail e perfil. O sistema mostra uma senha provisória para você repassar; no primeiro acesso a pessoa cria a própria senha.
Esqueceu a senha? Clique em **Nova senha** ao lado do usuário. Para tirar o acesso, **Desativar** (as sessões abertas caem na hora).

## Atalhos

| Atalho | O que faz |
|---|---|
| `Ctrl K` (ou `⌘ K`) | Pesquisa global: clientes, orçamentos, pedidos, materiais, lançamentos e comandos |
| `/` | Busca da lista da página |
| `?` | Lista de atalhos |
| `G` depois `I/O/P/C/T/M/F/R/A/D/S` | Ir para Início, Orçamentos, Produção, Clientes, Tipologias, Materiais, Financeiro, A receber, A pagar, DRE, Configurações |
| `N` depois `O/C/D` | Novo orçamento, novo cliente, nova despesa |

---

## Desenvolvimento local

```bash
cp .dev.vars.example .dev.vars   # ajuste o e-mail
npm run db:migrar:local
npm run dev                      # http://localhost:8787
```

Localmente, com o banco vazio, a tela de **Primeiro acesso** cria o administrador com o e-mail de `ADMIN_EMAIL` do `.dev.vars`.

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

## Próximos passos

Ideias levantadas a partir de outros ERPs do setor:
- Obras e instalação: ordem de serviço, agenda de equipes, check-in, fotos e despesas de deslocamento com comprovante
- Produção: plano de corte com aproveitamento de barras e retalhos, beneficiamento terceirizado (pintura, têmpera)
- Estoque e compras: estoque por obra, alerta de mínimo, pedido de compra a partir da lista de materiais
- Portal do cliente para aprovar a proposta por link
- Importação de cadastros por planilha (Excel/CSV) e do extrato bancário (OFX) para conciliar automaticamente

## Novidades de 15/12
- **Clientes e fornecedores** numa tela só (Comercial → Clientes e fornecedores). No cadastro, basta escolher se é cliente ou fornecedor.
- **Relatório de contas a pagar/receber** por período (botão "Relatório / PDF" nas telas de contas): filtros de situação e período, agrupamento por vencimento, pessoa ou categoria; imprime em A4 deitado ou salva em PDF.
- **Tutorial de boas-vindas** no primeiro acesso de cada usuário (migração 0009). Pode ser revisto no menu do usuário.
- **Usuários**: criar pelo atalho N U ou pelo menu do usuário; o admin pode gerar senha provisória ou definir a senha; mensagem de acesso pronta para copiar ou enviar pelo WhatsApp.


## Novidades de 17/12
- **Celular**: nenhuma tela passa da largura; listas rolam de lado; formulários sem zoom automático do iPhone; menu recolhível.
- **Excluir pedido** (botão Excluir na página do pedido): mostra antes tudo o que vai junto. Contas a receber do pedido e seus recebimentos são excluídos; contas a pagar ligadas ficam, sem o vínculo; custos da produção, parcelas e histórico são apagados; o orçamento volta para "enviado". Exige permissão de escrita em pedidos (e no financeiro, se houver contas a receber). Uma cópia completa vai para a auditoria.
- **Excluir orçamento** (botão Excluir na página do orçamento): apaga o orçamento e os itens; se ele já virou pedido, o pedido vai junto com as mesmas regras e o mesmo aviso da exclusão de pedido.

## Novidades de 17/12 (tarde)
- **Proposta pelo WhatsApp com aprovação online**: no orçamento, "Enviar pelo WhatsApp" gera um link seguro (token de 256 bits, só o hash fica no banco; vale até a validade; um link novo invalida o anterior). O cliente abre `/p/<token>` sem login, vê a proposta (sem custos) e **aprova** (nome, CPF/CNPJ opcional, aceite) ou **pede ajuste**. Na aprovação, o pedido, as parcelas (da condição de pagamento) e as contas a receber são gerados sozinhos. O orçamento mostra se o cliente abriu o link e o que respondeu.
- **Comissões** (Financeiro → Comissões): % por vendedor (Configurações → Usuários), vendedor escolhido no orçamento, % congelado na aprovação. Calculadas sobre o **recebido** no período; "Lançar no contas a pagar" cria uma conta por pedido (categoria Comissões, entra no custo do pedido). Cada recebimento só gera comissão uma vez; se a conta for cancelada, volta para "a lançar".
- **Conciliação bancária** (Financeiro → Conciliação): importa extrato **OFX** (SGML e XML, Windows-1252 ou UTF-8), sem duplicar (FITID). Sugere o pagamento já lançado (conciliar), a conta em aberto de mesmo valor (dar baixa) ou criar o lançamento; também dá para ignorar e desfazer.
- **Vendas e metas** (Resultados → Vendas e metas): vendido × meta por mês, pedidos, ticket médio, conversão de orçamentos, recebido, e recortes por vendedor, material (alumínio/PVC), clientes e tipologias. Metas definidas pelo administrador.

## Novidades de 17/12 (fim da manhã)
- **Aviso de novidades** ilustrado (`componentes/Novidades.tsx`): aparece uma vez para cada usuário (`usuarios.novidades_vistas`, migração 0011). Para anunciar novidades futuras, edite a lista e troque `VERSAO_NOVIDADES`. Usuário novo vê o tutorial, não o aviso. Pode ser reaberto no menu do usuário.
- **Dados da empresa na proposta** (migração 0012, editáveis em Configurações → Padrões): razão social, CNPJ, IE, endereço, telefone e e-mail no cabeçalho da proposta (tela, PDF e link do cliente) e no rodapé do relatório de contas.
- Regras de celular valem só na tela (`@media screen`), para não afetar a impressão/PDF.
- **Datas das parcelas no orçamento** (migração 0013, `orcamentos.vencimentos_json`): ao escolher a condição (ex.: 3x), o orçamento mostra cada parcela com a data sugerida e permite trocar; as datas vão para a proposta, para o link do cliente e para as contas a receber na aprovação.
- **Pedidos e orçamentos excluídos** (Produção → Excluídos, ou Orçamentos → Excluídos): lista o que foi excluído e permite **restaurar** a partir da cópia guardada na auditoria (pedido, parcelas, contas a receber, recebimentos, custos da produção, orçamento e itens), com o mesmo id. Se o número foi usado por um pedido/orçamento novo depois, volta com o próximo número livre e avisa. Contas a pagar desvinculadas na exclusão não são religadas automaticamente.

## Novidades de 28/12
- **Funcionários** (Financeiro → Funcionários, migração 0014): cadastro simples (nome, CPF, função, setor produção/escritório, salário, PIX). Na ficha: adiantamentos (já pagos ou a pagar, com o mês da folha em que serão descontados), outros pagamentos (13º, férias, rescisão, benefícios, bônus), quitar, alterar vencimento e cancelar.
- **Folha automática** (migração 0015, `src/worker/lib/folha.ts`): todo mês cada funcionário ativo ganha sozinho a conta do salário no contas a pagar (salário − vales do mês; vence no dia de pagamento do cadastro ou no 5º dia útil do mês seguinte). Cada vale lançado/alterado/cancelado recalcula o salário. FGTS (8%) e INSS (tabela progressiva) entram como contas **estimadas** por setor, vencendo dia 20. Contas que vieram do recibo ou foram alteradas/canceladas à mão não são mais mexidas (`lancamentos.origem_pessoal`: automatico | recibo | manual). Contas novas só nascem do mês atual em diante.
- **Importar recibos do contador** (`/funcionarios/importar`): o PDF de "Recibo de Pagamento" é lido no navegador (pdfjs-dist, `src/client/recibos.ts`), sem enviar o arquivo; ignora a 2ª via; casa por código da folha/nome; cadastra quem não existe; o líquido corrige o salário do mês, e o FGTS do mês (+ consignado do Crédito do Trabalhador, opcional) e o INSS descontado substituem as guias estimadas. Pode importar de novo (substitui o que não foi pago).
- **Pedido**: quadro "Custo e margem" com o custo real até agora (custos da produção + compras ligadas) e a margem atual, atualizado a cada lançamento.
- **Extrato da conta** (Contas bancárias → Extrato): botões no topo para **Saldo inicial**, **Transferência**, **Importar OFX** e **Novo lançamento** (entrada ou saída já realizada na conta, com categoria). A conciliação com o extrato do banco virou a aba "Conciliar com o banco" dentro do extrato (a página separada redireciona para Contas bancárias).
- **Relatório por pessoa** (`/financeiro/relatorio-pessoa`, botão "Por pessoa" nas contas e "Relatório" na ficha do funcionário): tudo que foi lançado para um cliente, fornecedor ou funcionário, com cores (verde liquidado, amarelo em aberto, vermelho vencido), filtros a pagar/receber, situação e período; imprime ou salva em PDF.
- **Lançamentos numa tela só** (Financeiro → Lançamentos, `/financeiro/lancamentos`): abas Tudo / A receber / A pagar; "Novo lançamento" com a escolha **Conta a pagar**, **Conta a receber** ou **Vale de funcionário**, e o histórico (categoria). As rotas antigas `/financeiro/receber` e `/financeiro/pagar` continuam abrindo a mesma tela.
- **Funcionários**: lista com salário, vales do mês e quanto falta pagar; botão **Excluir** na ficha (apaga as contas ainda sem pagamento; o que já foi pago fica no financeiro e na DRE, sem o vínculo; cópia na auditoria); quadro "Folha do mês" com salários, vales, FGTS e INSS (estimado/confirmado). Os vales são lançados em Lançamentos.
- **Cadastro rápido no lançamento**: botão "+ Novo" ao lado de Fornecedor/Cliente no novo lançamento (nome, CPF/CNPJ e telefone); o cadastro novo já fica selecionado.
