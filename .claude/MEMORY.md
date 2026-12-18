# MEMORY.md — Controle Laticínio (Laticínio Beatriz)

> Documento vivo do projeto. **Toda alteração de funcionalidade, regra de negócio, modelo de dados ou tela deve ser refletida aqui** (ver seção [Histórico de alterações](#14-histórico-de-alterações)).
> Última revisão completa: 2026-12-12 (commit `ac7b66d`).

---

## 1. Visão geral

Sistema web interno de gestão de um **laticínio** (fabricação de queijos), cobrindo:

| Módulo | Objetivo |
|---|---|
| **Ordens de compra / Cotações** | Solicitar compras (insumos, serviços), aprovar a necessidade, receber cotações de fornecedores e aprovar a melhor. |
| **Contas a pagar** | Lançar, aprovar, enviar para pagamento e pagar contas, com parcelamento, anexos (pedido, NF, boletos, comprovante) e histórico completo. |
| **Pagamentos / Caixa** | Baixa das contas em caixas (saldo e extrato), estorno de pagamento, entradas/saídas avulsas. |
| **Produção** | Cadastro de produtos acabados (queijos), insumos (leite, coalho, sal, fermento…) e produtos derivados (ex.: ricota), ordens de produção com consumo de insumos, derivados obtidos (abatem o custo e entram no estoque) e resultado (kg de queijo e nº de peças). |
| **Cadastros** | Fornecedores (CNPJ/CPF com consulta automática à Receita e CEP), categorias (plano de contas gerencial), formas de pagamento, unidades de medida. |
| **Usuários e acesso** | Permissões de ação + acesso por tela/aba + ações extras da produção. |

Princípio central: **segregação de funções** — quem lança não aprova, quem aprova não paga (exceto ADMIN), e tudo fica registrado (quem/quando/motivo).

---

## 2. Stack e infraestrutura

- **Next.js 14.2 (App Router)** + React 18 + TypeScript, **Server Actions** para todas as mutações.
- **Tailwind CSS 3** (classes utilitárias + `btn`, `btn-primary` etc. em `src/app/globals.css`).
- **PostgreSQL (Neon)** via **Prisma 5.22** (`previewFeatures = ["relationJoins"]`).
- **Auth**: JWT HS256 (`jose`) em cookie `session` httpOnly (7 dias); senha com `bcryptjs`.
- **Validação**: `zod` + validações manuais com `UserError`.
- **Arquivos**: AWS S3 (bucket privado) via `@aws-sdk/client-s3`; o banco guarda só `storageKey`.
- **APIs externas**: BrasilAPI / CNPJ.ws (CNPJ), ViaCEP / BrasilAPI (CEP).
- Fuso de referência: `America/Fortaleza` (`todayISO`), datas `@db.Date` gravadas como `YYYY-MM-DDT00:00:00.000Z`.

### Variáveis de ambiente (`.env.example`)
`DATABASE_URL` (Neon **pooler**: precisa de `&pgbouncer=true` — sem isso, depois de uma migration que muda tipo de coluna dá `cached plan must not change result type`), `AUTH_SECRET`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `AWS_REGION`, `S3_BUCKET`, `S3_PREFIX` (opcional, padrão `anexos`), `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`.

### Scripts npm
| Script | O que faz |
|---|---|
| `dev` / `build` / `start` | Next (o build roda `prisma generate` antes). |
| `db:migrate` / `db:deploy` | `prisma migrate dev` / `deploy`. |
| `db:seed` | `prisma/seed.ts`: admin, plano de contas (`prisma/categorias.ts`), formas de pagamento e caixas (Caixa Principal, Bradesco, Brasil). |
| `db:reset` | `scripts/resetar-banco.ts` — **apaga definitivamente** todos os PDFs do S3 (inclusive versões) e todos os dados, depois roda o seed. |
| `db:categorias` | `scripts/cadastrar-categorias.ts` — cadastra/reativa o plano de contas sem resetar. |
| `db:converter-ordens` | `scripts/converter-contas-em-ordens.ts` — migra contas antigas para o fluxo de ordens de compra. |
| `db:studio` | Prisma Studio. |

Outros scripts (`npx tsx --env-file=.env scripts/...`):
- `migrar-anexos-s3.ts` — move PDFs antigos (coluna `data`) para o S3 (idempotente).
- `verificar-s3.ts` — testa permissões S3 das credenciais (cria/apaga arquivo de teste).
- `juntar-parcelas-aprovadas.ts` — junta parcelas divididas no fluxo antigo de volta em uma conta com plano de parcelas.
- `produtos-maiusculas.ts` — converte nomes de produtos/insumos para maiúsculas.

---

## 3. Estrutura de pastas

```
prisma/
  schema.prisma          modelo de dados
  migrations/            histórico de migrations (ordem cronológica no nome)
  seed.ts, categorias.ts seed e plano de contas gerencial
scripts/                 manutenção/migração de dados (ver acima)
src/
  middleware.ts          bloqueia tudo sem JWT válido → /login
  app/
    actions.ts           server actions: sessão, contas, pagamentos, caixa, usuários, cadastros, ordens de compra, cotações
    producao-actions.ts  server actions do módulo Produção
    login/               tela de login
    (app)/               telas autenticadas (layout com menu do topo)
    anexos/[id]          rota GET: arquivo anexado a conta (S3 ou bytes legados)
    anexos/cotacao/[id]  rota GET: arquivo de proposta de cotação
    avatar/[id]          rota GET: foto do usuário (cache por ?v=<chave>)
    api/cnpj/[cnpj]      rota GET: consulta CNPJ (logado)
    api/cep/[cep]        rota GET: consulta CEP (logado)
  components/            componentes React (client e server)
  lib/                   regras compartilhadas (auth, telas, formatação, S3, parcelamento…)
```

---

## 4. Modelo de dados (Prisma)

### Enums
- `Permission`: `LANCAR`, `APROVAR`, `PAGAR`, `CAIXA`, `ESTORNAR`, `ADMIN`.
- `AccountStatus`: `PENDENTE` → `APROVADA` → `PAGA`; também `REJEITADA`, `CANCELADA`.
- `PurchaseOrderStatus`: `PENDENTE` → `APROVADA` (em cotação) → `CONCLUIDA`; também `REJEITADA`, `CANCELADA`.
- `QuoteStatus`: `PENDENTE`, `APROVADA`, `DESCARTADA` (outra cotação da ordem foi aprovada).
- `MovementType`: `ENTRADA`, `SAIDA`.
- `AttachmentKind`: `PEDIDO`, `NOTA_FISCAL`, `BOLETO`, `COMPROVANTE`.
- `PersonType`: `CNPJ`, `CPF`.
- `ProductKind`: `ACABADO` (o que é produzido, ex.: queijo), `INSUMO` (consumido na produção), `PRODUTO` (derivado obtido junto na produção de um acabado, ex.: ricota do soro; tem estoque).
- `ProductionStatus`: `INICIADA`, `CONCLUIDA`.

### Modelos
| Modelo | Papel / campos-chave |
|---|---|
| `User` | `name` (único, usado no login), `email`, `passwordHash`, `avatarKey` (S3), `permissions[]`, `telas[]` (chaves de `lib/telas.ts`), `menuFavoritos[]` (códigos das rotinas favoritadas no menu hambúrguer), `profileId` (perfil de acesso, opcional), `active`. |
| `AccessProfile` | Perfil de acesso: `name` único, `description`, `rights`, `users`. |
| `AccessProfileRight` | Direitos de um perfil numa rotina do menu ☰: `codigo` + `visualizar`, `incluir`, `alterar`, `excluir` (`@@unique[profileId, codigo]`). |
| `Supplier` | Fornecedor: `name` único, `personType`, `document` (só dígitos), endereço completo, 3 telefones (empresa/financeiro/comercial), `active`. |
| `Category` | Plano de contas gerencial: `name` único, `active`. |
| `PaymentMethod` | Forma de pagamento; se o nome contém "pix", a conta exige `pixKey`. |
| `Account` | Conta a pagar: `code` sequencial, descrição, fornecedor, categoria, forma de pagamento, `amount`, `dueDate`, `notes`, `parcelas` (JSON do plano enquanto não enviada para pagamento), `parcelamentoId` (agrupa parcelas desmembradas), `purchaseOrderId`, e trilha completa: `createdBy`, `reviewedBy/At`, `rejectionReason`, `sentToPaymentBy/At`, `paidBy/At`, `paymentReference`, `canceledBy/At`, `cancelReason`, `cashRegisterId`. |
| `Attachment` | Anexo de conta (PDF/JPG/PNG) no S3 (`storageKey`) ou legado em `data`. |
| `AccountEdit` | Histórico de alterações `{campo, de, para}` (edição de conta rejeitada/pendente). |
| `Rejection` | Histórico de rejeições de contas. |
| `AccountNote` | Observações adicionais (Pagamentos, estornos, alterações de parcela). |
| `CashRegister` | Caixa: `name`, `balance`, `active`. |
| `CashMovement` | Extrato: tipo, valor, descrição, `accountId` (único, liga ao pagamento), usuário. |
| `PurchaseOrder` | Ordem de compra: `code`, descrição, categoria, notas, status, revisão, `canceledAt`. |
| `Quote` | Cotação de fornecedor para uma ordem: valor, vencimento, `parcelas`, forma de pagamento, `pixKey`, status, aprovador. |
| `QuoteAttachment` | Arquivos da proposta (S3). |
| `PurchaseOrderRejection` | Histórico de rejeições da ordem (com cancelamento da rejeição). |
| `PurchaseOrderNote` | Observações do histórico da ordem (ex.: estorno de cancelamento). |
| `Product` | Produto acabado, insumo ou produto derivado: `name` único (MAIÚSCULAS), `kind`, `unit` (sigla de `Unit`), `cost` (Decimal 14,5, opcional: custo unitário do insumo / valor unitário do derivado, em R$ por unidade), `stock` (Decimal 14,3, estoque atual na unidade do produto; queijo = kg — movimentado pelas ordens de produção), `stockPieces` (Int, estoque em peças do produto acabado), `active`. |
| `ProductInput` | Insumos pré-configurados de um produto acabado (`@@unique[productId, inputId]`). |
| `ProductDerivative` | Derivados (produtos `PRODUTO`) pré-configurados de um produto acabado (`@@unique[productId, derivativeId]`). |
| `ProductionOrder` | Ordem de produção: `number` único (texto), produto, `date`, status, `notes`, `producedKg` (Decimal 14,3), `producedPieces`. |
| `ProductionOrderItem` | Consumo de insumo na ordem (`quantity` Decimal 14,3; `unitCost` Decimal 14,5 = custo unitário gravado na ordem, total = quantity × unitCost). |
| `ProductionOrderDerivative` | Derivado obtido na ordem (`productId`, `quantity` Decimal 14,3, `unitValue` Decimal 14,5 = valor abatido do custo; total = quantity × unitValue). |
| `StockMovement` | Movimentação de estoque: `productId`, `type` (`MovementType` ENTRADA/SAIDA), `quantity`, `pieces` (Int?, peças do produto acabado), `description`, `productionOrderId` (SetNull se a ordem for excluída), `createdById`, `createdAt`. O saldo fica em `Product.stock`. |
| `Unit` | Unidade de medida: `name` (ex.: QUILOGRAMA) e `symbol` (ex.: KG), ambos únicos. |

---

## 5. Autenticação, permissões e acesso por tela

- **`src/middleware.ts`**: sem JWT válido → redireciona para `/login` (exceto assets).
- **`lib/auth.ts`**
  - `createSession(userId)` / `destroySession()` — cookie `session`.
  - `getUser()` (cacheado por request) — lê o usuário **do banco a cada requisição** (mudanças de permissão valem na hora); inativo = deslogado.
  - `requireUser()`, `can(user, p)` (ADMIN vale como todas), `requirePermission(p)` (lança `UserError`), `exigirTela(user, key)` (redireciona para a primeira tela liberada).
- **`lib/permissions.ts`**: `PERMISSIONS` e rótulos (`PERMISSION_LABEL`).
- **`lib/telas.ts`** — acesso por tela gravado em `User.telas`:
  - `TELAS`: PAINEL, PRODUCAO, CONTAS, ORDENS_COMPRA (LANCAR ou APROVAR), PAGAMENTOS (PAGAR), CAIXA (CAIXA ou PAGAR), USUARIOS (ADMIN), FORNECEDORES / CATEGORIAS / FORMAS_PAGAMENTO (LANCAR). Para ver: tela marcada **e** permissão exigida; ADMIN vê tudo.
  - `ABAS_CONTAS` + `abaKey()` → chaves `ABA_TODAS`, `ABA_PENDENTE`, …, `ABA_VENCIDAS`.
  - `ACOES_PRODUCAO`: `PRODUCAO_REABRIR`, `PRODUCAO_EXCLUIR_CONCLUIDA`.
  - `podeVerTela`, `podeVerAba`, `podeReabrirProducao`, `podeExcluirProducaoConcluida`, `telasVisiveis`, `telaInicial`, `TODAS_TELAS`.

### Perfis de acesso (rotinas do menu ☰) — `lib/menu.ts` / `lib/auth.ts`
Dois sistemas convivem: (1) **permissões + telas** do usuário (menu do topo, regras financeiras — inalterado) e (2) **perfil de acesso** com direitos por rotina do menu hambúrguer.
- `podeRotina(user, codigo, acao)`: ADMIN sempre; rotina com `tela` exige também `podeVerTela`; **sem perfil** → só rotinas ligadas a telas existentes (12, 13, 15, 16) com todos os direitos (comportamento anterior); **com perfil** → o direito marcado (Incluir/Alterar/Excluir só valem com Visualizar).
- `getUser()` carrega `profile.rights` junto com o usuário (uma consulta).
- `exigirRotina(user, codigo)` nas páginas (sem Visualizar → redirect com erro); `checarRotina(user, codigo, acao)` nas actions (UserError; **no-op para usuário sem perfil**, que segue só as regras antigas da action).
- Aplicado em: 12 Fornecedores (lista, editar, novo, `gravarFornecedor` incl. cadastro rápido: incluir/alterar), 13 Produtos (página, `salvarProduto`, `adicionar/removerInsumoProduto` = alterar; esconde "+ Produto" e "Salvar"), páginas provisórias (11, 14, 17, 21, 22, 3–6). 15 Usuários e 16 Perfis continuam exigindo ADMIN.
- Exclusão: produtos acabados e insumos podem ser excluídos **só por ADMIN**; com movimentação em ordens, confirmação extra ("Excluir mesmo assim") e a movimentação é apagada junto; Fornecedores continuam só com ativo/inativo (= alterar).
- **Ao implementar um módulo novo**: `exigirRotina` na página e `checarRotina(user, codigo, "incluir"|"alterar"|"excluir")` em cada action.

### Regras de segurança/negócio transversais
- Quem **lançou** a conta não a aprova; quem **aprovou** não a paga; quem **criou** a ordem de compra não aprova a ordem nem a cotação — **exceto ADMIN**.
- Operações críticas em `prisma.$transaction` com `updateMany` condicionado ao status (concorrência otimista: "alterada por outra pessoa").
- Arquivos sobem ao S3 **antes** da transação (`comPdfsNoS3`); se a transação falhar, são removidos. Exclusões do S3 são o último passo da transação.
- Tipo real do arquivo validado pela assinatura de bytes (PDF/JPG/PNG), máx. 5 MB, máx. 3 por campo (`lib/anexos.ts`).

---

## 6. Fluxo de compras e contas a pagar

```
Ordem de compra (PENDENTE) ──aprovar──▶ APROVADA (em cotação) ──aprovar cotação──▶ CONCLUIDA
                         └─rejeitar─▶ REJEITADA (pode cancelar a rejeição)
Cotação aprovada ──▶ Conta(s) já APROVADA(s) ──Enviar p/ pagamento──▶ "A pagar" ──Pagar──▶ PAGA
Conta lançada direto ──▶ PENDENTE ──aprovar──▶ APROVADA ... (mesmo fluxo)
```

### Server actions — `src/app/actions.ts`

**Sessão / minha conta**
- `alternarFavoritoMenu(codigo)` — favorita/desfavorita rotina do menu hambúrguer (ver 8.1).
- `login` — login por nome de usuário + senha; cria sessão.
- `logout`.
- `alterarSenha` / `alterarFoto` — menu do avatar (foto JPG/PNG/WEBP no S3). Retornam `Resultado {ok|erro}` para toast.

**Contas**
- `lancarContas` (LANCAR) — lança várias contas de uma vez (até 200 linhas, JSON `rows`), com anexos por linha (pedido, NF, boletos — um boleto por parcela). Fornecedor/categoria/forma de pagamento precisam existir e estar ativos (`buscarCadastros`). Parcelada (≥2 parcelas): vira **uma** conta com o plano em `parcelas`; a soma deve bater com o total.
- `cancelar` — cancela conta.
- `cancelarAprovacao` — cancela conta pendente na tela de aprovação, com motivo.
- `excluirAprovada` — cancela conta aprovada mantendo histórico e apaga o boleto do S3. Quem lançou, quem aprovou ou ADMIN; depois de enviada para pagamento só ADMIN.
- `estornarCancelamentoConta` (ESTORNAR) — desfaz cancelamento (conta de ordem só se a ordem estiver concluída).
- `editarConta` — edita conta pendente/rejeitada (dados e anexos); quem lançou ou ADMIN; em rejeitadas grava `AccountEdit`.
- `gerenciarAnexos` — janela "Anexar": gerencia anexos e, em contas aprovadas não enviadas, o plano de parcelas (incluir/remover parcelas, vencimentos; valor por parcela só ADMIN; sobra dividida igualmente) e o boleto de cada parcela.
- `aprovar` (APROVAR) — PENDENTE → APROVADA (não aprova as próprias).
- `rejeitar` (APROVAR) — PENDENTE/APROVADA → REJEITADA com motivo; grava `Rejection`.
- `enviarParaPagamento` (LANCAR/APROVAR/ADMIN) — marca `sentToPayment*`; **conta parcelada é desmembrada aqui**: a própria conta vira a 1ª parcela, as demais são criadas como `"Descrição (k/n)"` com mesmo `parcelamentoId`; boleto da parcela é movido, pedido/NF são copiados no S3.
- `alterarParcelaAPagar` (ADMIN) — altera valor/vencimento de conta já enviada; registra em `AccountNote`.
- `adicionarObservacao` — nova observação numa conta aprovada (Pagamentos).

**Pagamentos e caixa**
- `pagar` (PAGAR) — exige APROVADA + enviada; quem aprovou não paga; debita o caixa, cria `CashMovement` SAIDA; comprovante opcional (só pagando uma conta por vez).
- `estornarPagamento` (ESTORNAR) — PAGA → APROVADA (a pagar); saída permanece no extrato sem vínculo, cria ENTRADA "Estorno do pagamento", devolve saldo; grava nota com motivo.
- `criarCaixa` (CAIXA) — nome + saldo inicial (gera ENTRADA "Saldo inicial").
- `movimentarCaixa` (CAIXA) — entrada/saída avulsa; saída não deixa saldo negativo.

**Usuários (ADMIN)**
- `criarUsuario` / `atualizarUsuario` — nome e e-mail únicos, senha ≥ 6, permissões, telas e perfil de acesso (`profileId`, via `perfilDoForm`); admin não remove o próprio acesso de ADMIN.

**Perfis de acesso (ADMIN)**
- `salvarPerfil` — cria/altera perfil (nome único, descrição) e regrava a árvore de direitos (campo JSON `direitos`); só códigos de rotinas do `MENU`; I/A/E forçam Visualizar; rotinas sem direito não são gravadas.
- `excluirPerfil` — exclui; usuários ligados ficam sem perfil (`onDelete: SetNull`).

**Cadastros**
- `salvarFornecedor` / `cadastrarFornecedorRapido` (via `gravarFornecedor`) — valida CNPJ/CPF, CEP, UF, telefones (DDD+número); documento e nome únicos. O cadastro rápido (modal/aba do "+" no lançamento) força ativo.
- `salvarCategoria` / `cadastrarCategoriaRapido`.
- `salvarFormaPagamento`.

**Ordens de compra e cotações**
- `criarOrdemCompra` (LANCAR) — descrição, categoria, observações → PENDENTE.
- `aprovarOrdemCompra` / `rejeitarOrdemCompra` (APROVAR; criador não aprova) — rejeição grava `PurchaseOrderRejection`.
- `cancelarRejeicaoOrdem` — volta a PENDENTE.
- `adicionarCotacao` / `editarCotacao` / `excluirCotacao` — em ordem aprovada; fornecedor, valor, vencimento/parcelas, forma de pagamento, proposta anexada. Editar/excluir: quem incluiu ou ADMIN, só cotação pendente.
- `aprovarCotacao` — ordem → CONCLUIDA, demais cotações → DESCARTADA, cotação vira conta(s) já APROVADA(s) aguardando "Enviar para pagamento"; proposta copiada como "Pedido".
- `cancelarAprovacaoCotacao` — ordem volta a "Em cotação", contas geradas canceladas (bloqueado se alguma já foi paga).
- `editarOrdemCompra` — quem criou ou ADMIN; contas não pagas acompanham descrição/categoria.
- `excluirOrdemCompra` — cancela a ordem (regras variam por status).
- `estornarCancelamentoOrdem` (ESTORNAR) — desfaz cancelamento da ordem.
- `excluirOrdemCanceladaDefinitivo` — apaga de vez ordem cancelada (cotações, anexos S3); contas geradas perdem o vínculo.

Helpers internos relevantes: `buscarCadastros`, `chavePix`, `lerPdfs`, `tipoDoArquivo`, `excluirDoS3`, `telaAprovacao`/`TELAS_APROVACAO` (para voltar à mesma tela após a ação), `ordemParaAprovar`, `lerCotacao`.

---

## 7. Módulo Produção (laticínio)

Telas: `/producao` (ordens) e `/producao/produtos` (produtos e insumos). Acesso: tela `PRODUCAO` marcada no perfil (não depende de permissão de ação).

### Server actions — `src/app/producao-actions.ts`
- `salvarProduto` — cria/edita produto (`ACABADO`, `INSUMO` ou `PRODUTO`), nome em MAIÚSCULAS, unidade obrigatória e cadastrada; para insumos grava o **custo unitário** e para produtos derivados o **valor unitário** (`cost`, até 5 casas, vazio = sem valor; só altera se o campo vier no formulário); para acabados grava a lista de insumos pré-configurados (`temInsumos` + `insumos`) e de **derivados** (`temDerivados` + `derivados`, só produtos `PRODUTO`, nunca o próprio).
- `excluirProduto(id, mesmoAssim)` — exclui produto acabado, insumo ou produto derivado, **só ADMIN**; derivado com lançamentos em ordens → sai das ordens (muda o custo líquido) e o estoque/movimentações dele são apagados (cascade); acabado com ordens concluídas → estorna antes o estoque delas (`estornarEstoqueOrdem`); apaga a configuração de insumos (cascade; no insumo, some dos produtos acabados onde estava configurado). Com movimentação só exclui com `mesmoAssim`: **acabado → exclui também as ordens de produção dele**; **insumo → remove seus lançamentos das ordens** (muda o custo delas). Botão `ExcluirProduto` (confirmação; com movimentação mostra aviso em vermelho e o botão vira "Excluir mesmo assim"): ao lado de Salvar no produto acabado e ícone de lixeira na tabela de insumos de `/producao/produtos`.
- `atualizarCustoInsumo(id, valor)` — edição inline do custo unitário do insumo (tabela de insumos em `/producao/produtos`); até 5 casas, vazio = sem custo; exige Alterar na rotina 13. Ordens já gravadas não mudam.
- `adicionarInsumoProduto` / `removerInsumoProduto` — ajusta a configuração de insumos direto pela ordem de produção ("+ Insumos" / lixeira); ordens já gravadas não mudam.
- `adicionarDerivadoProduto` / `removerDerivadoProduto` — idem para os derivados ("+ Derivados" / lixeira na ordem); exige Alterar na rotina 13; derivado precisa ser `PRODUTO` ativo e diferente do produto.
- `atualizarCustoInsumo` também altera o **valor unitário do produto derivado** (tabela "Produtos derivados").
- `criarUnidade(nome, sigla)` — cadastra unidade sem sair da página (sigla ≤ 10, únicos).
- `criarOrdemProducao` — número (único), produto acabado, data, observações, quantidades por insumo (`qtd_<inputId>`, aceita `1.234,5`, até 3 casas; 0/vazio = não consumido) e custo unitário por insumo (`custo_<inputId>`, até 5 casas, vem preenchido com o custo do cadastro e pode ser alterado; gravado em `unitCost` — mudar o custo do cadastro depois não altera ordens já gravadas).
- Derivados na ordem (`criarOrdemProducao`/`atualizarOrdemProducao`): `dqtd_<productId>` (quantidade obtida, até 3 casas; 0/vazio = não lança) e `dval_<productId>` (valor unitário, até 5 casas, vem do `cost` do produto derivado; vazio = não abate). Aceita os derivados configurados no produto e, editando com o mesmo produto, os já lançados.
- `atualizarOrdemProducao` — só ordens INICIADAS; substitui os itens e os derivados.
- `atualizarQtdInsumoOrdem(itemId, valor)` — edição inline da quantidade de um insumo.
- `atualizarCustoItemOrdem(itemId)` / `atualizarCustosOrdem(ordemId)` — **só ADMIN**: recalcula o `unitCost` de um insumo / de todos os insumos da ordem com o custo atual do cadastro (`Product.cost`); vale para ordens iniciadas e concluídas; insumos sem custo cadastrado não são alterados.
- `concluirOrdemProducao` — exige **kg de queijo produzido** (> 0) e **nº de peças** (inteiro > 0) → CONCLUIDA; na mesma transação **movimenta o estoque** (`lancarEstoqueOrdem` → `movimentar`: atualiza `Product.stock` e grava `StockMovement`): **ENTRADA do produto acabado em kg e em peças** (`stock` += kg, `stockPieces` += peças; a movimentação guarda os dois), **SAIDA de cada insumo** consumido e **ENTRADA de cada derivado**. Só conclui se ainda estiver INICIADA (evita lançamento duplo).
- `alterarStatusProducao` — só reabre (CONCLUIDA → INICIADA), exige `PRODUCAO_REABRIR` (ou ADMIN); **exclui kg e peças** (`producedKg`/`producedPieces` = null), que devem ser informados de novo ao concluir. Botão `ReabrirOrdemProducao` pede confirmação avisando isso (insumos e custos são mantidos). **Estorna** o estoque da ordem (`estornarEstoqueOrdem`: pelo saldo (quantidade e peças) das `StockMovement` da ordem, lança o movimento contrário por produto — ordens concluídas antes do controle de estoque não têm movimentações e não geram estorno); volta a movimentar ao concluir de novo.
- `excluirOrdemProducao` — iniciada: qualquer usuário da tela; concluída: exige `PRODUCAO_EXCLUIR_CONCLUIDA` (ou ADMIN) e **estorna** o estoque da ordem (`estornarEstoqueOrdem`) antes de excluir.
- Estoque pode ficar negativo (não há bloqueio; aparece em vermelho). Não há entrada de insumos por compra nem ajuste manual ainda — o saldo dos insumos só diminui pelas ordens.

Tela `/producao`: abas Iniciadas/Concluídas (com contagem), filtro por data (`de`/`ate`) — **Concluídas abre por padrão no dia de hoje** (sem `de`/`ate` na URL), **Iniciadas abre sem datas**; as abas não carregam as datas; "Limpar" em Concluídas usa `?de=&ate=` (vazios = todas); o filtro (`FiltroDatasProducao`) atualiza a lista sozinho ao alterar as datas (sem botão Filtrar, espera de 400 ms, `router.replace`); a contagem da outra aba usa o padrão dela, sugere o próximo número de ordem, formulário de nova ordem (`?nova=`) e edição (`?editar=`).

**Custo de insumos:**
- Formulário da ordem: colunas Quantidade, Un., Custo unit. (R$), Total (qtd × custo, calculado ao digitar) e rodapé "Custo total de insumos". Na edição usa o custo gravado; ordens antigas sem custo sugerem o custo atual do cadastro.
- Lista de ordens: etiquetas separadas **Produção** (kg · peças), **Insumos** (custo total) e, só nas **concluídas** com kg > 0 e custo, **Custo médio** (R$/kg, destacada); na aba **Concluídas**, cards de resumo no topo (respeitam o filtro de datas, sem o limite de 200 da lista): Produção total (kg, peças, nº de ordens), Insumos (custo total) e Custo médio/kg (Σ custo ÷ Σ kg das ordens com kg e custo); ao expandir (só uma ordem aberta por vez: abrir uma fecha as outras), tabela com custo unitário, total por insumo e total geral. **ADMIN** vê o botão "Atualizar todos os custos" (cabeçalho dos insumos) e um botão ⟳ por insumo; custo diferente do cadastro fica em âmbar (tooltip com o custo atual) e os botões ficam destacados.
- Cadastro do insumo (modal "+ Produto", tipo Insumo): campo "Custo unitário (R$ por <unidade>)".
- `/producao/produtos`: cada produto acabado mostra **Custo médio por kg** = Σ custo de insumos ÷ Σ kg produzidos das ordens **concluídas** com kg > 0 e ao menos um insumo com custo (média ponderada pela produção).
**Derivados e estoque:**
- Cadastro: modal "+ Produto" tem o tipo **Produto (derivado)** (`PRODUTO`), com campo "Valor unitário (R$ por <unidade>)".
- `/producao/produtos`: no produto acabado, ao lado da busca de insumos, botão **+ Derivados** abre a busca de produtos derivados (`*` lista todos); a lista "Derivados deste produto" é gravada no Salvar (`InsumosProduto`). Abaixo dos insumos, tabela **Produtos derivados** (unidade, valor unitário editável por duplo clique, **estoque**; lixeira só ADMIN) — `TabelaInsumos` com `derivados`.
- Formulário da ordem: botão **+ Derivados** ao lado de "+ Insumos" (adiciona à configuração do produto) e tabela de derivados (Quantidade obtida, Un., Valor unit., Total negativo, lixeira) com rodapé "Valor dos derivados" e **Custo líquido da produção** (insumos − derivados).
- Lista de ordens: etiqueta **Derivados** (− valor total; tooltip com as quantidades); ao expandir, tabela "Derivados obtidos" (indica se já foram lançados no estoque) e custo líquido. **Custo médio/kg** (ordem, cards da aba Concluídas e `/producao/produtos`) passa a usar o **custo líquido** (insumos − derivados); o card Insumos mostra também derivados e líquido.
- `/producao/produtos`: cada produto acabado mostra a etiqueta **Estoque: X kg · N peças** (vermelha se negativo).
- `/producao/produtos`: abaixo dos produtos acabados, tabela **Insumos cadastrados** (nome, unidade, custo unitário, **estoque**; inativos riscados). Duplo clique no custo vira campo (Enter/sair salva, Esc cancela) — componente `TabelaInsumos`.

---

## 8. Telas (`src/app/(app)`)

| Rota | Tela |
|---|---|
| `/` | **Painel**: cards Aprovar (contas + ordens + orçamentos), Aprovadas, Rejeitadas, Vencidas, Pagas no mês (só ADMIN), Produção por status. Sem acesso → primeira tela liberada. |
| `/contas` | Contas por aba (Todas, Aprovar, Aprovada, Rejeitada, Paga, Cancelada, Vencidas), filtros, ações em lote, histórico. Filtros `envio=enviar|enviadas` nas aprovadas. |
| `/ordens`, `/ordens/nova`, `/ordens/[id]` | Ordens de compra (aba Aprovar dividida em Ordens, Orçamentos e Contas), criação, detalhe com cotações e contas geradas. Botão "Lançar contas" (modal) fica aqui. |
| `/pagamentos` | Abas "A pagar" (botão Pagar, alterar parcela) e "Pagas" (estorno, anexos); filtro por vencimento ou data de pagamento. |
| `/caixa` | Caixas, saldo e extrato; entradas/saídas avulsas. |
| `/fornecedores`, `/novo`, `/[id]` | Lista (ativos/inativos/todos, busca na tela) e cadastro. |
| `/categorias`, `/nova` | Plano de contas. |
| `/formas-pagamento` | Formas de pagamento. |
| `/usuarios` | Usuários, permissões, telas, abas e ações de produção. |
| `/producao`, `/producao/produtos` | Ver seção 7. |
| `/aprovacoes`, `/contas/nova` | Legadas — mantidas só para links antigos (redirecionam). |
| `/perfis` | Perfis de acesso: novo perfil (`?novo=1`), cada perfil recolhível com nome, descrição, árvore de direitos (`ArvoreDireitos`), usuários ligados e excluir. |
| `/clientes`, `/rotas`, `/veiculos`, `/vendas/faturamento`, `/vendas/comissoes`, `/logistica`, `/frota`, `/fiscal`, `/relatorios` | Módulos do menu hambúrguer ainda em desenvolvimento (ver 8.1). |
| `/login` | Login. |

---

## 8.1 Menu hambúrguer e código de rotina

No header, à esquerda: botão **☰** (painel lateral com os módulos) + campo **Cód.** (digitar o código e teclar Enter abre a rotina).
Definição única em `src/lib/menu.ts` (`MENU`), componente `src/components/MenuHamburguer.tsx`.

> ⚠️ **EM DESENVOLVIMENTO — liberado só para o usuário `Kleves`.** Controlado por `MENU_LIBERADO_PARA` em `src/lib/menu.ts` (`menuLiberado(user)`, usado no `layout.tsx` e em `alternarFavoritoMenu`). Para liberar para validação/produção: deixar a lista vazia (`[]`). Os demais usuários não veem o ☰ nem o campo de código (o header volta ao layout de 2 colunas); as páginas provisórias já ficam bloqueadas para quem não tem perfil (`exigirRotina`).

| Código | Rotina | Rota | Situação |
|---|---|---|---|
| 1 | Cadastros | — (só agrupa) | — |
| 11 | Cadastrar Clientes | `/clientes` | em desenvolvimento |
| 12 | Cadastrar Fornecedores | `/fornecedores` | existente (tela FORNECEDORES) |
| 13 | Cadastrar Produtos | `/producao/produtos` | existente (tela PRODUCAO) |
| 14 | Cadastrar Rotas | `/rotas` | em desenvolvimento |
| 15 | Cadastrar Usuários | `/usuarios` | existente (tela USUARIOS — só ADMIN) |
| 16 | Cadastrar Perfil (perfil de **acesso dos usuários**) | `/perfis` | existente (tela USUARIOS — só ADMIN): árvore menu/submenu × Visualizar/Incluir/Alterar/Excluir |
| 17 | Cadastrar Veículos | `/veiculos` | em desenvolvimento |
| 2 | Vendas | — (só agrupa) | — |
| 21 | Faturamento | `/vendas/faturamento` | em desenvolvimento |
| 22 | Comissões | `/vendas/comissoes` | em desenvolvimento |
| 3 | Logística | `/logistica` | em desenvolvimento |
| 4 | Frota | `/frota` | em desenvolvimento |
| 5 | Fiscal | `/fiscal` | em desenvolvimento |
| 6 | Relatórios | `/relatorios` | em desenvolvimento |

Regras:
- `menuDoUsuario(user)` filtra o menu pelo acesso: item com `tela` só aparece se `podeVerTela`; menu sem submenus visíveis some. O campo de código usa a **mesma lista filtrada**: código inexistente ou sem permissão → toast "Rotina X não encontrada ou sem permissão de acesso." Código de um menu com submenus (ex.: `1`) abre o painel com esse menu expandido.
- **Favoritos**: cada rotina que abre página (submenus e menus sem filhos, ex.: 3-Logística) tem uma estrela ☆/★. O grupo **Favoritos** fica sempre no topo do painel (expandido ao abrir), na ordem em que foram marcados. Gravado por usuário em `User.menuFavoritos` pela action `alternarFavoritoMenu(codigo)` (`actions.ts`), que só aceita rotinas que o usuário pode acessar; a tela atualiza na hora (otimista) e desfaz se o servidor recusar. Favorito de rotina que perdeu o acesso deixa de aparecer (continua gravado).
- As páginas continuam validando o acesso no servidor (`exigirTela`).
- Páginas "em desenvolvimento" usam `components/EmDesenvolvimento.tsx` e por ora só exigem login. **Ao implementar um módulo**: criar a chave em `TELAS` (`lib/telas.ts`), pôr `tela` no item de `MENU` e `exigirTela` na página.
- Novo item de menu: acrescentar em `MENU` com código único (submenu = código do pai + sequência).

## 9. Bibliotecas (`src/lib`)

| Arquivo | Conteúdo |
|---|---|
| `action.ts` | `run(errPath, okPath, fn)` — executa a action; `UserError` → redirect com `?erro=`, sucesso → `?ok=`; `revalidatePath("/", "layout")`. **Padrão de todas as actions de formulário.** |
| `errors.ts` | `UserError` — erro de regra exibido ao usuário. |
| `db.ts` | `prisma` singleton. |
| `auth.ts`, `permissions.ts`, `telas.ts` | Ver seção 5. |
| `format.ts` | `STATUS` (rótulos/cores de contas), `APROVADA_SEM_ENVIO`, `brl`, `dateBR`, `dateTimeBR`, `todayISO`, `parseMoney`, `parseDecimalBR`, `custoBR`, `custoCampo`, `maskMoney`, `ehPix`, `formaPagamentoTexto`, `lerParcelas`, `boletosDoPlano`, `dividirCentavos`, `descricaoSemParcela`. |
| `parcelamento.ts` | `codigosParcelamento`, `comNotasDaPrimeiraParcela`, `parcelasAtivas`, `numeroParcela`, `parcelasComBoletos`. |
| `anexos.ts` | Limites (`MAX_ANEXOS=3`, `MAX_PDF_MB=5`), tipos aceitos, `podeAnexar`, `motivoNaoAnexa`, `TIPOS_ANEXO`. |
| `storage.ts` | S3: `enviarPdf`, `copiarPdf`, `lerArquivo`, `enviarAvatar`, `excluirPdfs`, `removerPdfs`, `apagarTodosPdfsDefinitivo`, `comPdfsNoS3`. |
| `documentos.ts` | Máscaras e validação: CNPJ, CPF, CEP, telefone, `UFS`, `soDigitos`. |
| `consultas.ts` | `consultarCnpj`, `consultarCep` (com provedores de reserva). |
| `menu.ts` | `MENU` (módulos numerados do hambúrguer), `ROTINAS`, `rotinaPorCodigo`, `ACOES_ROTINA`, `podeRotina`, `menuDoUsuario` (filtra por Visualizar). |
| `ordens.tsx` | `STATUS_ORDEM`, `STATUS_COTACAO`, `Selo`, `historicoOrdem`. |

---

## 10. Componentes principais (`src/components`)

- **Contas**: `TabelaContas`, `AcoesContas`, `AcoesAprovacao`, `EditarConta`, `ExcluirAprovada`, `LancamentoForm`, `LancarContasModal`, `ParcelasEditor`, `SeloParcelamento`, `StatusBadge`.
- **Anexos**: `Anexos`, `AnexosEditor`, `GerenciarAnexos`, `PdfPicker`.
- **Pagamentos**: `PagarConta`, `EstornarPagamento`, `AdicionarObservacao`, `Observacoes`, `ObsRecolhivel`.
- **Ordens de compra**: `AcoesOrdem`, `EditarExcluirOrdem`, `EstornarCancelamentoOrdem`, `ExcluirOrdemCancelada`, `NovaCotacao`, `IncluirCotacao`, `EditarCotacao`, `OrdensEmCotacao`, `SecoesAprovacaoOrdens`.
- **Produção**: `NovaOrdemProducao` (insumos e derivados), `LinhaOrdemProducao`, `ConcluirOrdemProducao`, `ExcluirOrdemProducao`, `InsumosProduto`, `TabelaInsumos`, `FiltroDatasProducao`, `NovoProdutoModal`, `CampoUnidade`.
- **Cadastros**: `FornecedorForm`, `CadastroRapido`, `CampoCategoria`.
- **UI genérica**: `ConfirmarDialog`, `MotivoDialog`, `Toast`, `SubmitButton`, `CampoBusca`, `CampoBuscaForm`, `AreaBusca`, `ListaFiltrada`, `FiltroAutomatico`, `CheckAll`, `TextoResumido`, `CampoSenha`, `Icones`.
- **Perfis**: `ArvoreDireitos` (árvore MENU × V/I/A/E; linha de menu e cabeçalho marcam em lote, estado parcial; I/A/E marcam V, desmarcar V limpa a linha; envia JSON em `direitos`), `ExcluirPerfil`.
- **Layout**: `MenuHamburguer` (☰ + campo de código de rotina), `EmDesenvolvimento` (página provisória de módulo), `NavLinks` (menu do topo conforme telas liberadas), `MenuUsuario` (avatar, senha, foto, sair), `FormLogin`.

---

## 11. Convenções de código

- Idioma do domínio, UI, mensagens e nomes de funções: **português (pt-BR)**. Campos do banco em inglês.
- Mutações sempre em **Server Actions**; formulários usam `run()` e devolvem para a mesma tela preservando filtros. Actions chamadas por componentes client sem redirect retornam `{ ok, erro }`.
- Erros de regra: `throw new UserError("mensagem")`.
- Valores monetários `Decimal(14,2)`; quantidades de produção `Decimal(14,3)`; custo unitário de insumo `Decimal(14,5)`; parse de entrada pt-BR (`parseMoney`, `parseQtd`, `parseDecimalBR`).
- Nomes de produtos/insumos/unidades em MAIÚSCULAS.
- Nova migration: pasta `prisma/migrations/AAAAMMDDHHMMSS_nome/`.
- Nova tela de menu: adicionar em `TELAS` (`lib/telas.ts`) e usar `exigirTela` na página.

---

## 12. Pendências / próximos passos sugeridos
- Aviso por e-mail aos aprovadores; exportação para Excel.
- Produção: rendimento (litros de leite por kg de queijo), entrada de insumos no estoque (compras) e ajuste/inventário manual, saída de produto acabado (vendas), extrato de movimentações, lote/validade.

---

## 13. Como manter este arquivo
A cada alteração no projeto, atualizar: a seção afetada (modelo, actions, telas, regras) **e** adicionar uma linha no histórico abaixo (data, commit/assunto, resumo).

## 14. Histórico de alterações
| Data | Alteração |
|---|---|
| 2026-12-18 | Lista de ordens de produção: abrir uma ordem fecha as outras (`LinhaOrdemProducao`, evento `producao:ordem-aberta`). |
| 2026-12-18 | Queijo controlado em kg e em peças no estoque: `Product.stockPieces` e `StockMovement.pieces` (migration `20261218170000_estoque_pecas`); a conclusão lança kg e peças, o estorno desfaz os dois. |
| 2026-12-18 | Estoque movimentado pela ordem de produção: ao concluir, entra o produto acabado (kg ou peças conforme a unidade), saem os insumos consumidos e entram os derivados; reabrir/excluir estorna pelo saldo das movimentações da ordem (`lancarEstoqueOrdem` / `estornarEstoqueOrdem`). Estoque exibido para acabados e insumos em `/producao/produtos`. |
| 2026-12-18 | Derivados da produção e estoque: tipo de produto `PRODUTO` (Produto derivado) no cadastro; botão "+ Derivados" no produto acabado e na ordem; derivados abatem o custo (custo líquido/custo médio) e entram no estoque ao concluir a ordem (estorno ao reabrir/excluir). Migration `20261218160000_derivados_estoque` (`Product.stock`, `ProductDerivative`, `ProductionOrderDerivative`, `StockMovement`). |
| 2026-12-18 | Excluir produto/insumo com movimentação: aviso e "Excluir mesmo assim" (acabado apaga as ordens dele; insumo sai das ordens). |
| 2026-12-18 | Excluir produto acabado e insumo em `/producao/produtos` (`excluirProduto`, `ExcluirProduto`), só ADMIN e só sem uso em ordens de produção. |
| 2026-12-18 | Reabrir ordem de produção: confirmação avisando que kg e peças serão excluídos, e a action passa a apagá-los (`ReabrirOrdemProducao`). |
| 2026-12-18 | Filtro de datas da Produção atualiza a lista automaticamente (componente `FiltroDatasProducao`, sem botão Filtrar). |
| 2026-12-18 | Produção: aba Concluídas abre filtrada no dia atual; Iniciadas sem datas; Limpar em Concluídas mostra todas. |
| 2026-12-18 | Aba Concluídas da Produção: resumo no topo com produção total, custo de insumos e custo médio/kg das ordens filtradas. |
| 2026-12-18 | Lista de ordens: etiquetas separadas Produção, Insumos e Custo médio/kg (este só nas concluídas). |
| 2026-12-18 | Atualizar custo dos insumos da ordem pelo cadastro (por insumo e da ordem toda), só ADMIN — actions `atualizarCustoItemOrdem` / `atualizarCustosOrdem`, ícone `IconeAtualizar`. |
| 2026-12-18 | `DATABASE_URL` com `pgbouncer=true` (pooler do Neon) — corrige erro "cached plan must not change result type" após a migration de 5 casas. |
| 2026-12-18 | Tabela "Insumos cadastrados" em `/producao/produtos` com edição do custo por duplo clique (`TabelaInsumos`, action `atualizarCustoInsumo`). |
| 2026-12-18 | Custo unitário dos insumos com até 5 casas decimais (Decimal 14,5) — migration `20261218140000_custo_insumos_5_casas` (a `custo_insumos` original foi aplicada com 14,4). |
| 2026-12-18 | Custo médio do produto acabado passa a ser só por kg (removido R$/peça). |
| 2026-12-18 | Custo de insumos: `Product.cost` e `ProductionOrderItem.unitCost` (migration `20261218120000_custo_insumos`); custo unitário/total por insumo e custo total na ordem de produção; custo médio (R$/kg) do produto acabado em `/producao/produtos`. Helpers `parseDecimalBR`, `custoBR`, `custoCampo` em `lib/format.ts`. |
| 2026-12-12 | Menu ☰ e campo de código restritos ao usuário Kleves enquanto em desenvolvimento (`MENU_LIBERADO_PARA`). |
| 2026-12-12 | Perfis de acesso (16-Cadastrar Perfil): árvore de menus/submenus com Visualizar/Incluir/Alterar/Excluir, perfil no cadastro de usuário, checagem em páginas/actions das rotinas. Migration `20261212130000_access_profiles`. |
| 2026-12-12 | "Perfil Veículos" substituído por 16-Cadastrar Perfil (`/perfis`) e 17-Cadastrar Veículos (`/veiculos`), ambos provisórios. |
| 2026-12-12 | Menu Cadastros: 15-Cadastrar Usuários (`/usuarios`) e 16-Perfil Veículos (provisória). |
| 2026-12-12 | Favoritos no menu hambúrguer (estrela em cada rotina, grupo Favoritos no topo). Migration `20261212120000_user_menu_favoritos` (`User.menuFavoritos`). |
| 2026-12-12 | Menu hambúrguer no header com módulos numerados (Cadastros, Vendas, Logística, Frota, Fiscal, Relatórios) e campo de código de rotina com controle de acesso; páginas provisórias dos módulos novos (seção 8.1). |
| 2026-12-12 | Criação deste MEMORY.md documentando o estado atual (até `ac7b66d` — kg de queijo e peças na conclusão da ordem de produção). |
| 2026-12-11 | Migration `producao_resultado`: `producedKg` e `producedPieces` na ordem de produção. |
| 2026-12-10 | Módulo Produção (`producao`, `unidades`). |
| 2026-11-27 | "Enviar para pagamento" (`sentToPayment*`). |
| 2026-11-23 | Notas de ordem de compra; permissão `ESTORNAR`. |
| 2026-11-12 | Ordens de compra, cotações, rejeições de ordem; anexo comprovante. |
| 2026-11-09/11 | Formas de pagamento, parcelas/parcelamento, acesso por tela (`telas`). |
| 2026-11-03/08 | Init, histórico de rejeições, cancelamento, anexos (S3), edição de conta, fornecedores detalhados, categorias ativas, observações, avatar. |
