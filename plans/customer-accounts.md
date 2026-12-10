# Contas de cliente do webshop (login, perfil da empresa, acompanhamento de RFQ/pedidos, gate no checkout)

- status: draft (decisões 1–11 de Patrick incorporadas em 2026-12-09; pendente apenas 12 (webhook CRM, v2) e 1 item pré-lançamento de e-mail: confirmar limites/SMTP autenticado do Simply a partir de Vercel/Supabase)
- requested: 2026-12-09 · by: Patrick Oliveira
- idioma do plano: pt-BR · idioma do código/copy base: en (`messages/en/`)

## Goal
Criar contas de cliente **exclusivas do webshop** (nunca do admin), operação **global**: login por e-mail + código OTP (senha e OAuth Google/Microsoft já construídos atrás de feature flags desligadas), perfil pessoa/empresa dirigido pelo **país** (documentos, endereços e telefones validados por país; empresa ou pessoa física conforme regras do país), endereços e equipe; acompanhamento de solicitações de cotação (RFQ) com linha do tempo, versões de cotação, aceite/recusa, mensagens, histórico de cotações antigas e "pedir novamente". O checkout (hoje RFQ, no futuro compra) só pode ser **finalizado** por usuário autenticado com cadastro completo para o seu país — a montagem do carrinho continua anônima e um fluxo "Complete seu cadastro" guia o que falta. O modelo nasce preparado para pagamento e logística, o CRM continua recebendo leads e o admin ganha um módulo de clientes robusto (lista com busca/filtros/visões salvas, detalhe em abas, pedidos, cotações, mensagens, auditoria).

---

## 1. Objetivo e escopo

### Em escopo (MVP + v2)
| Tema | Entregável |
|------|-----------|
| Autenticação | E-mail + OTP 6 dígitos (Supabase Auth), Turnstile, cookies httpOnly via `@supabase/ssr`, logout, `next` com allow-list. **Senha opcional e OAuth Google/Microsoft implementados e testados atrás de flags (off)** + seção "Próximos passos" (16) |
| Separação admin × cliente | `customer_profiles`, `app_metadata.account_type`, remoção do auto-insert em `cms_user_profiles`, **bloqueio bidirecional** (e-mail de cliente nunca vira admin/Casdoor e vice-versa), redirecionamentos no proxy |
| Cadastro dirigido por país | Registro TS `src/lib/account/countries/` com documentos (CNPJ/CPF, EIN, VAT, USCC, RFC, genérico), formatos de endereço (CEP/ZIP, estados), telefone E.164, tipo de conta (empresa/pessoa física) por país; perfil leve após OTP; "Complete seu cadastro" (dashboard, checkout, e-mail); checkout bloqueia envio até os campos obrigatórios do país estarem completos |
| Perfil | Pessoa (país, nome, telefone, idioma, notificações, CPF quando pessoa física BR) e Conta comercial (empresa **ou** pessoa física): razão social, documentos por país, moeda padrão; endereços; equipe (owner/admin/buyer/viewer) com convite |
| Pedidos (RFQ) | `customer_orders` + itens + eventos + versões de cotação (PDF, validade configurável) + mensagens; transições por RPC; "pedir novamente" |
| Histórico | Submissões `quote` antigas (`cms_form_submissions`) vinculadas ao e-mail verificado aparecem em `/account/orders` na aba **Histórico** (somente leitura, não viram pedidos) |
| Gate no checkout | Carrinho anônimo preservado; passo inline OTP no envio; criação silenciosa de conta; completude por país inline; toggle de emergência `shopConfig.rfq.requireAccount` (default on) |
| Admin | Módulo `customers`: lista com busca/filtros/visões salvas/colunas, detalhe em abas (visão geral, empresa & documentos, contatos/equipe, endereços, pedidos/RFQs, histórico de cotações, mensagens, atividade/auditoria, notas), ações rápidas, atalhos de teclado; `/admin/orders`; configuração de validade/lembrete; vínculo com `/admin/forms/quotes` |
| CRM | Encaminhamento continua; site = fonte da verdade do status; MVP: staff atualiza no admin; webhook assinado de retorno (v2) |
| E-mails | **Simply SMTP (`smtp.simply.com:587`, STARTTLS) no MVP** via adaptador com **fila/throttle** no banco (`customer_email_outbox`), caixas separadas `noreply@` (app) e `login@` (Supabase Auth OTP); Resend REST como alternativa pronta (`EMAIL_PROVIDER`); transacionais só com link + referência; nome do vendedor (sem e-mail) |
| LGPD | Base contratual, opt-in marketing separado e versionado, exportação JSON, exclusão com anonimização, encarregado (DPO) `info@oboya-horticulture.com`, **transferência internacional (Supabase us-west-2, EUA) divulgada no aviso de privacidade** |
| Qualidade | Checklists de segurança, mobile/a11y, testes unit/e2e/RLS, observabilidade |

### Fora de escopo (agora)
- Pagamento online, frete real, rastreio, NF/fatura (modelo preparado; Fase 3).
- Aprovação manual de contas/empresas (**decidido: não**; status `pending_review` permanece no enum apenas para bloqueios manuais do admin).
- Chat em tempo real; consulta automática de CNPJ/VIES online (v2); multi-empresa na UI (modelo suporta).
- Ativar senha/OAuth em produção (código pronto; ativação segue a seção 16 quando Patrick decidir).
- **Newsletters/marketing por e-mail**: nunca pela infra desta entrega (proibido pelos termos do Simply SMTP; se vier a existir, usa provedor próprio de marketing).

---

## 2. Decisões de arquitetura

### 2.1 Método de autenticação — **decidido (revisado 2026-12-09: senha primeiro)**
> Decisão do dono: login **password-first**. Padrão: e-mail + senha; cadastro e recuperação por OTP de e-mail (código de 6–8 dígitos, rótulo "e-mail code") seguido de criação de senha obrigatória (mín. 9, HIBP). Contas só-OTP existentes recebem o passo "criar senha" no próximo login por código (rastreado em `app_metadata.has_password`, só service role). A tabela abaixo é o histórico das opções; hoje A = cadastro/recuperação/fallback, B = login principal (flag **ligada por padrão**; `ACCOUNT_AUTH_PASSWORD_ENABLED=false` = chave de emergência: UI só com código).
| Opção | Prós | Contras |
|-------|------|---------|
| **A. E-mail + OTP (6–8 dígitos; cadastro, recuperação, fallback)** | Sem senha; scanners corporativos não queimam o código; enumeration-safe (`shouldCreateUser: true`); cria conta silenciosamente | Depende de SMTP rápido; 1 fator |
| **B. Senha (login principal, flag on por padrão)** | Familiar para quem usa muito | Reset/vazamentos; só comprimento ≥ 9 + verificação de vazamento (HIBP k-anonymity), sem regras de composição |
| **C. OAuth Google/Microsoft (construído, flag off)** | Rápido em empresas Google Workspace/M365 | App registration; tela de consentimento |
| D. Magic link | Simples | Consumido por scanners | 

Flags (server env, lidas em RSC e passadas ao client como props; nunca `NEXT_PUBLIC_`): `ACCOUNT_AUTH_PASSWORD_ENABLED`, `ACCOUNT_AUTH_GOOGLE_ENABLED`, `ACCOUNT_AUTH_MICROSOFT_ENABLED` (`PASSWORD` default **`true`**, os demais `false`). Com flag off: botões/rotas não aparecem **e** os route handlers correspondentes respondem 404. Template Supabase "Magic Link" com `{{ .Token }}`; OTP 10 min; **CAPTCHA do Supabase Auth fica OFF** (exigiria captcha em toda chamada de auth); Turnstile é verificado pelo nosso servidor (`verifyTurnstile`).

### 2.2 Separação de clientes e admins — **decidido: bloqueio bidirecional**
Mesmo projeto Supabase e mesma `auth.users`; separação por tabela + regras:
1. Privilégio nunca vem de `user_metadata`. `app_metadata.account_type ∈ {customer, staff}` escrito só por service role e usado apenas como defesa em profundidade/roteamento; autorização real = `cms_user_profiles` ativo (staff) ou `customer_profiles` ativo (cliente).
2. **Drop** da policy `"Users insert own profile"` em `cms_user_profiles` (hoje qualquer `authenticated` — inclusive cliente criado por OTP — pode virar `viewer` ativo do CMS). Pré-requisito: builder confirma por grep que a criação de perfil staff é 100% service role; se algum fluxo usar cliente de usuário, movê-lo.
3. **Enforcement do bloqueio** (vale também para service role, por isso trigger separado do `cms_protect_profile_columns`, que faz bypass de service role):
   - Trigger `account_identity_guard` BEFORE INSERT em `cms_user_profiles`: `raise exception 'account_type_conflict' using errcode='P0001', hint='customer'` se `exists customer_profiles where id = NEW.id`.
   - Trigger idêntico em `customer_profiles`: raise se `exists cms_user_profiles where id = NEW.id`.
   - RPC `account_identity_for_email(p_email)` (SECURITY DEFINER, **service role only**) → `'customer' | 'staff' | 'none'` consultando `auth.users` + perfis; usada por: Casdoor callback (`src/app/api/auth/casdoor/callback/route.ts`, antes de `cms_casdoor_find_user_id_by_email`/criação) → redireciona `/admin/login?error=customer_account`; criação de usuário admin (`/api/cms/users`) → 409 `customer_account`; aprovação de access-request Casdoor → recusa com mesmo erro; bootstrap de cliente → 409 `staff_account`.
   - Mensagens (en): admin `admin.users.errors.customerAccount` "This e-mail belongs to a shop customer account and cannot be used for staff access."; cliente `account.staffAccount.body` "This e-mail belongs to an Oboya team account. Use the admin login instead."
4. `updateSession` (`/admin*`): usuário com `app_metadata.account_type='customer'` ou sem perfil CMS → redirect `/{locale}/account` (hoje cairia em 403 após login).
5. DAL `requireCustomer()` recusa usuário com `cms_user_profiles` (tela `account.staffAccount`).

### 2.3 Modelo de dados
Tabelas novas `customer_*` com RLS por `company_members`; RFQ autenticado gera na mesma RPC transacional o `customer_orders` (fonte da verdade para o cliente) **e** o `cms_form_submissions type=quote` (inbox + CRM), ligados por `customer_orders.submission_id` e `data.customerOrderId`. Submissões antigas **não** viram pedidos: ficam em `customer_submission_links` (histórico, seção 5.4/5.8).

### 2.4 Fonte da verdade × CRM — **decidido (2026-12-09)**
Casdoor é **só admin**; clientes entram por e-mail (OTP) e, quando ativados, Google/Microsoft. Site é a fonte do status visível ao cliente; staff move status **manualmente** em `/admin/orders`; **a cada transição o site envia o novo status ao CRM** (saída, assinada HMAC, via `after()` + `crm_sync_*`, mesmo padrão de `src/lib/crm/forward.server.ts`; env `CRM_ORDER_STATUS_URL`, desligado se ausente) — entra na T9c. Entrada CRM → site continua v2 (T13).
Staff move status em `/admin/orders`; mapeamento para `cms_form_submissions.status` (5.6); `LeadDetail` vinculado desabilita o seletor de status. v2: `POST /api/integrations/crm/orders/status` (HMAC `CRM_ORDERS_SECRET`, padrão `signed-request.ts`).

### 2.5 E-mail — **decidido: Simply SMTP no MVP, Resend como alternativa pronta**
**Fatos:** domínio `oboya-horticulture.com` hospedado no Simply.com; DNS **já verificado**: SPF `v=spf1 include:spf.simply.com -all`, DKIM `simplycom1/simplycom2._domainkey` → `dkim1/dkim2.simply.com`, DMARC `_dmarc` → `dmarc.simply.com`. Caixa `noreply@oboya-horticulture.com` criada. SMTP para apps externas: **`smtp.simply.com`, porta 587, STARTTLS, usuário = e-mail completo, senha da caixa** (env, nunca em código). **Não usar `websmtp.simply.com`** (só para sites hospedados no Simply; o site está na Vercel).

**Limites oficiais do Simply** (FAQ 639): autenticação obrigatória; remetente deve ser do domínio logado; **proibido mass mailing/newsletter/marketing**; rejeita > 300/min por remetente e > 1000/h por login; **conta pode ser auto-suspensa se > 300 e-mails ou > 300 destinatários em 2 h**. Teto prático: **~300 transacionais / 2 h por caixa**.

| Opção | Papel | Dependência |
|---|---|---|
| **`smtp` (Simply) — MVP** | Adaptador `src/lib/email/providers/smtp.server.ts` via **`nodemailer`** (+ `@types/nodemailer`). Justificativa: Node não tem cliente SMTP nativo; implementar SMTP/STARTTLS/AUTH LOGIN à mão é inseguro e frágil; nodemailer é o padrão de facto, sem deps transitivas, só em módulos `server-only` com `runtime = "nodejs"` | nova (declarar no report) |
| `resend` — alternativa pronta | `src/lib/email/providers/resend.server.ts` via `fetch` REST. **Atenção SPF `-all`:** enviar `From: @oboya-horticulture.com` pela Resend **sem antes** adicionar `include:` da Resend ao SPF e os CNAMEs DKIM dela faz o DMARC falhar/rejeitar. Ativação documentada em 16.5 | nenhuma |

**Arquitetura obrigatória por causa dos limites:**
- **Fila no banco** `customer_email_outbox` (M6) + **drenagem por cron** `/api/cron/email-outbox` a cada 5 min: nenhuma rota envia SMTP inline; rotas apenas enfileiram (`enqueueEmail`). O worker respeita **orçamento configurável** `EMAIL_HOURLY_BUDGET` (default **100/h**) e `EMAIL_BURST_MAX` (default 20 por execução), prioridade (`otp_fallback` > `order_update` > `message` > `reminder` > `completeness`), retries com backoff exponencial (1 m, 5 m, 30 m, 2 h, máx. 6), `dedupe_key` (idempotência de lembretes/crons), estados `queued|sending|sent|failed|cancelled`, sem corpo com PII armazenado além do necessário (template + params; purge de `sent` após 30 d).
- **Duas caixas:** `noreply@oboya-horticulture.com` para notificações da aplicação (`SMTP_USER`) e **`login@oboya-horticulture.com`** (a criar no Simply) para o **SMTP customizado do Supabase Auth** (OTP, reset, troca de e-mail). Assim um burst de OTP não suspende os e-mails de pedidos e vice-versa. Supabase Auth → "Rate limit for sending emails" ajustado a ≤ 100/h.
- **Crons nunca em burst:** expiração/lembretes/completude só **enfileiram**; o worker escoa dentro do orçamento (um lembrete pode atrasar horas — aceitável; aviso no admin se fila > 200).
- **Monitoramento:** contadores de `failed` por hora (alerta > 5), tamanho da fila, idade do item mais antigo; painel mínimo em `/admin/settings` ("E-mail outbox": fila, falhas 24 h, último envio) e log sem PII.
- **Fallback:** quando o volume se aproximar do teto (fila média > 150/h), migrar para Resend (16.5). O adaptador torna isso uma troca de env + DNS.
- **Env:** `EMAIL_PROVIDER=smtp|resend`, `SMTP_HOST=smtp.simply.com`, `SMTP_PORT=587`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM` (= `SMTP_USER` no Simply; remetente deve ser o domínio logado), `EMAIL_REPLY_TO`, `RESEND_API_KEY` (opcional), `EMAIL_HOURLY_BUDGET`, `EMAIL_BURST_MAX`, `CUSTOMER_NOTIFY_STAFF_EMAIL`. Em dev sem config: `EMAIL_PROVIDER=log` (console sem PII).

### 2.6 Outras decisões
- **Mutations:** route handlers `src/app/api/account/**` (`isSameOrigin` + `readBoundedJson` + `zod` + `getUser()` + RLS/RPC). Sem Server Actions (padrão de testes do projeto).
- **Leitura RSC:** `createClient()` (cookie) + RLS; nunca `createPublicClient()` para dados de cliente; `/account/**` `force-dynamic`.
- **Proxy:** `refreshCustomerSession` para `/{locale}/account/**` e `/{locale}/checkout` sem redirecionamentos de admin (ver `node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md`).
- **Toggle de emergência:** `shopConfig.rfq.requireAccount` (default `true`) em `src/lib/cms/shop-config/types.ts` + admin; `false` restaura o fluxo anônimo atual (rota aceita payload completo como hoje, sem criar pedido, só submissão). Cobertura de teste para ambos os modos.
- **Validade/lembrete configuráveis:** `shopConfig.rfq.quoteValidityDays` (default 15) e `shopConfig.rfq.quoteReminderDays` (default 3) usados como default no formulário "publicar versão" e no cron.
- **Nome do vendedor:** `author_label`/`actor_label` = `cms_user_profiles.name` do staff (nunca e-mail); fallback "Oboya Sales" se vazio.
- **PDFs:** bucket privado `customer-documents`, URL assinada 60 s após checar membership.
- **Referência:** reutiliza `OBOYA-{CC}-{n}` de `addQuoteSubmissionWithReference`.
- **Contato do encarregado (DPO):** `info@oboya-horticulture.com`, em setting do CMS `privacy.dpoEmail` (editável, default = este valor); exibido em `/account/privacy`, no aviso de privacidade e no rodapé dos e-mails. Nunca hardcoded em componentes.

### 2.7 Esquema de cadastro dirigido por país — **decidido**
| Opção | Prós | Contras |
|---|---|---|
| **A. Registro TypeScript `src/lib/account/countries/registry.ts` (+ um arquivo por país) com validadores puros, usado no client (feedback inline) e no server (fonte da verdade), versionado em código e coberto por testes** | Tipado, testável, zero latência, igual no client e server; regras de checksum em código | Mudar regras exige deploy |
| B. Tabela `customer_country_rules` editável no admin | Sem deploy | Validadores (checksum CNPJ/CPF/RFC, VIES) não cabem em config; risco de config inválida; duplicação client/server |

**Recomendação:** A no MVP, com `overrides` leves opcionais no `shopConfig` (ex.: ligar/desligar "pessoa física" por país) em v2.

Estrutura de cada `CountryRule`:
| Campo | Descrição |
|---|---|
| `code` | ISO-3166-1 alpha-2 |
| `accountTypes` | `['company']` ou `['company','individual']` |
| `documents[]` | `{ id, label(key i18n), appliesTo: company|individual, required: boolean|'beforeFirstOrder', mask, normalize, validate }` |
| `address` | `{ postalCode: {pattern, label}, states?: [{code,name}] ou 'free', lines: 1|2, districtField: boolean, order: [...] }` |
| `phone` | `{ dialCode, e164Pattern }` — armazenado sempre E.164 |
| `defaultCurrency`, `locale` sugerido |
| `completenessForOrder` | lista de campos exigidos para enviar RFQ (2.7.1) |

Registro inicial (MVP) e fallback:
| País | Tipos | Documentos | Endereço |
|---|---|---|---|
| **BR** | company, individual | `cnpj` (checksum mód. 11, obrig. empresa antes do 1º pedido), `ie` (opcional, free 8–14 dígitos), `cpf` (checksum, obrig. pessoa física) | CEP `\d{5}-?\d{3}`, UF lista 27, bairro, 2 linhas |
| **US** | company, individual | `ein` (`\d{2}-?\d{7}`, opcional), `resale_certificate` (opcional, texto) | ZIP `\d{5}(-\d{4})?`, state lista 50+DC, 2 linhas |
| **UE** (AT, BE, DE, ES, FR, IT, NL, PL, PT, SE, … lista completa) | company, individual | `vat` (prefixo país + formato por país, validação de formato; VIES online = v2), opcional pessoa física | código postal por país, estado livre/opcional |
| **CN** | company (individual v2) | `uscc` (18 chars alfanum, checksum GB 32100) obrig. antes do 1º pedido | código postal `\d{6}`, província lista |
| **MX** | company, individual | `rfc` (12 pessoa moral / 13 física, formato + dígito verificador) | CP `\d{5}`, estado lista 32 |
| **Outros (fallback)** | company, individual | `tax_id` texto livre ≤ 32 + `tax_id_label` opcional ("VAT", "TIN"…), opcional | código postal livre, estado livre, 2 linhas |

Países do catálogo (`readMarketplaceCurrencies().countries`) sem regra própria usam o fallback automaticamente; o registro deve cobrir todos os mercados ativos em `data/shop`/CMS.

#### 2.7.1 Completude ("Complete seu cadastro")
`profileCompleteness(user, company, rule)` → `{ complete: boolean, missing: FieldRef[] }`. Exigido para enviar RFQ: país, nome, telefone E.164, tipo de conta, nome comercial (empresa) ou nome completo (pessoa física), documento obrigatório do país (`required: 'beforeFirstOrder'`), 1 endereço (cobrança) válido para o país. Surfaces: banner no dashboard (`account.completeness.*`), card inline no checkout (bloqueia o botão enviar, lista campos, formulário inline sem sair da página), e-mail "Complete seu cadastro" 24 h após o primeiro login se incompleto (uma vez). Computado também no servidor dentro de `/api/shop/rfq` (400 `profile_incomplete` + `missing[]`).

---

## 3. Fluxos de usuário

### 3.1 Cadastro / Login (país primeiro, perfil leve)
```mermaid
flowchart TD
  A[/account/login?next=...] --> B[Passo 0: País ▾ (pré-selecionado pelo mercado do shop)]
  B --> C[E-mail + Turnstile]
  C -->|signInWithOtp shouldCreateUser| D[Código 6 dígitos]
  D -->|verifyOtp ok| E[POST /api/account/bootstrap country, locale]
  E -->|identity=staff| X[account.staffAccount → link /admin]
  E -->|novo| F[cria customer_profiles(country) · app_metadata · vincula submissões antigas]
  F --> G[Passo leve: nome, tipo de conta (empresa/pessoa física conforme país), nome da empresa, telefone]
  G --> H[redirect safeAccountNext(next) · banner "Complete seu cadastro" se faltar documento/endereço]
  E -->|já existe| H
  D -->|código inválido/expirado| D2[Mensagem genérica + reenviar após 30 s]
  C -.flags on.-> P[Senha / Google / Microsoft]
```
**Revisão 2026-12-09 (password-first), mesmo componente `LoginFlow` em `/account/login`, `LoginDialog` e checkout `AccountGate`:**
1. Vista padrão "Sign in": e-mail + senha (mostrar/ocultar), "Forgot password?", "Sign in" (`POST /api/account/auth/password/sign-in`, enumeration-safe, rate-limited, depois bootstrap), botão "Create account" e link discreto "Sign in with an e-mail code instead".
2. Create account: país → e-mail → OTP (6–8 dígitos) → bootstrap → **Create your password** (`POST /api/account/auth/password/change`, ≥ 9 + HIBP, recent-login satisfeito logo após o OTP, marca `app_metadata.has_password`) → passo leve de perfil → fim.
3. Forgot password: e-mail → OTP → nova senha → logado (outras sessões revogadas pela rota).
4. Conta só-OTP: após login por código, `bootstrap` devolve `hasPassword=false` ⇒ passo de criar senha, **obrigatório** (sem "pular").
5. Flag off ⇒ UI só com código (país + e-mail + OTP + perfil), rotas de senha 404.
Removidos: `/account/login/password`, rotas `password/sign-up` e `password/reset` (links por e-mail substituídos por OTP).
Passo leve é suficiente para navegar, salvar favoritos e ver histórico; documentos e endereço são pedidos quando necessário (checkout/banner). OTP é enviado pelo Supabase Auth via SMTP `login@` (não passa pela fila da aplicação).

### 3.2 Gate no checkout com preservação do carrinho e completude
```mermaid
sequenceDiagram
  participant U as Comprador
  participant C as /checkout (client)
  participant S as /api/account/*
  participant R as /api/shop/rfq
  U->>C: monta carrinho (localStorage, inalterado)
  U->>C: "Enviar solicitação"
  C->>C: sem sessão → AccountGate inline (país → e-mail → OTP → passo leve)
  C->>S: bootstrap / company
  C->>S: GET /api/account/me (inclui completeness)
  alt incompleto para o país
    C->>C: CompletenessCard inline: campos faltantes (documento, endereço) com validação do registro
    C->>S: PATCH company / POST addresses
  end
  C->>R: POST /api/shop/rfq (cookie, captcha, companyId, addressIds)
  R->>R: getUser · isSameOrigin · completeness server-side · itens vs catálogo · RPC customer_create_order · enqueueEmail(rfqReceived)
  R-->>C: {referenceId}
```
Sem redirect; `next` allow-list; se `shopConfig.rfq.requireAccount=false` o gate não aparece e a rota aceita o payload anônimo atual.

### 3.3 Acompanhamento
`/account` (strip ação necessária + banner completude) → `/account/orders` (abas **Pedidos** | **Histórico**) → `/account/orders/[reference]` (timeline, cotação, mensagens).

### 3.4 Revisão / aceite de cotação
```mermaid
stateDiagram-v2
  [*] --> submitted
  submitted --> under_review: staff
  under_review --> quoted: staff publica vN (PDF, validade = shopConfig default editável)
  quoted --> revision_requested: cliente ≥ buyer
  revision_requested --> quoted: staff publica vN+1
  quoted --> accepted: cliente aceita (consentimento quote_acceptance, auditoria)
  quoted --> declined: cliente
  quoted --> expired: cron
  expired --> quoted: staff republica
  submitted --> cancelled: cliente/staff
  under_review --> cancelled: cliente/staff
  accepted --> in_production: staff (fase 3)
  in_production --> shipped: fase 3
  shipped --> delivered: fase 3
  accepted --> closed: staff
  declined --> closed
  cancelled --> closed
```

### 3.5 Pedir novamente
Detalhe → "Pedir novamente" → `/api/account/orders/[id]/reorder` valida contra catálogo → `ShopContext` recebe itens → diálogo "substituir ou mesclar" se carrinho não vazio. Também disponível em itens do **Histórico** (itens de `data.items` revalidados).

### 3.6 Convite de equipe
Owner/admin → e-mail + papel → `company_invites` (token sha256, 7 dias) → e-mail (fila) → convidado faz OTP com o mesmo e-mail → `/account/invite/[token]` → RPC aceita → auditoria. Último owner protegido por trigger.

### 3.7 Recuperação de acesso
Esqueci a senha (padrão): e-mail → OTP → nova senha → sessão ativa (a rota `change` revoga as outras sessões). Flag off: apenas novo OTP. Troca de e-mail com dupla confirmação (Supabase Auth, SMTP `login@`); ao confirmar, revogar outras sessões + auditoria.

### 3.8 Exclusão de conta
`/account/privacy` → confirmar e-mail → RPC `customer_delete_account()` (anonimiza perfil, remove memberships, bloqueia se último owner com pedidos, mantém pedidos/versões/aceites 5 anos, remove `customer_submission_links`, cancela itens `queued` do titular na outbox) → `auth.admin.deleteUser` → e-mail (com contato do encarregado).

### 3.9 Histórico de cotações antigas (**decidido: somente leitura**)
No bootstrap (e-mail verificado pelo OTP): RPC `customer_link_history()` (service role) grava em `customer_submission_links` `(user_id, submission_id)` para cada `cms_form_submissions type='quote'` com `lower(data->>'email') = lower(auth.users.email)` e `status <> 'spam'`. A aba Histórico lista via `GET /api/account/history` (service role lê as submissões **apenas** dos ids vinculados ao `auth.uid()`, projeta campos seguros: referência, data, itens, status mapeado para rótulo público, moeda/total se houver, escritório) — nunca expõe `meta`, notas internas ou dados de outro titular. Ações: ver detalhe (modal), "pedir novamente". Botão "Procurar solicitações antigas" reexecuta o link. Sem conversão automática em `customer_orders`.

### 3.10 "Complete seu cadastro"
Gatilhos: dashboard (banner persistente até completo), checkout (card bloqueante), e-mail único 24 h após primeiro login (enfileirado, prioridade baixa). Conteúdo: lista dos campos faltantes do país, CTA "Completar agora" → `/account/company?focus=<campo>`. Após completar: toast + `aria-live`.

---

## 4. Mapa de rotas e navegação

### 4.1 Rotas (sob `/[locale]`)
| Rota | Auth | Observação |
|------|------|-----------|
| `/account/login` | não | País → e-mail → OTP → passo leve; `?next=`; flags on: botões senha/OAuth |
| `/account/login/password` (flag) | não | Login/cadastro com senha; 404 com flag off |
| `/account` | sim | Dashboard: completude, ação necessária, recentes |
| `/account/orders` | sim | Abas Pedidos / Histórico; filtros em searchParams |
| `/account/orders/[reference]` | membro | Detalhe |
| `/account/company` | sim | Conta comercial (empresa ou pessoa física), documentos por país; `?focus=` |
| `/account/company/addresses` | sim | Endereços no formato do país |
| `/account/company/team` | sim | Equipe/convites (oculto para pessoa física) |
| `/account/invite/[token]` | sim | Aceitar convite |
| `/account/profile` | sim | Dados pessoais, idioma, notificações |
| `/account/profile/security` (flag) | sim | Definir/alterar senha, provedores vinculados |
| `/account/privacy` | sim | Consentimentos, exportar, excluir, transferência internacional, encarregado (DPO) |
| `/account/lists` (v2) | sim | Listas salvas |
| `/checkout` | gate no envio | AccountGate + CompletenessCard |

Fora do locale: `/auth/account/callback` (PKCE/OAuth/reset, `safeAccountNext`), `/api/account/**`, `/api/shop/rfq`, `/api/cron/**`.

### 4.2 Navegação
- **ShopHeader:** ícone `UserRound` com badge (ação necessária + cadastro incompleto); popover desktop (Minha conta, Pedidos, Empresa, Sair).
- **Navbar** (builder-site): link "My account" só em `/shop|/checkout|/account`.
- **AccountNav:** coluna esquerda (desktop) / chips roláveis (mobile).
- **Admin sidebar** (`src/lib/cms/navigation.ts`): novo grupo **Customers** entre "Forms" e "Marketplace": `Customers` (`/admin/customers`), `Orders & RFQs` (`/admin/orders`, badge "precisa de ação"), `Settings → Quotes` (validade/lembrete/requireAccount na página de `shopConfig`, com âncora), `Settings → E-mail outbox` (painel da fila). `admin-path-module.ts`: `/admin/customers`, `/admin/orders` → módulo `customers`.

### 4.3 Estados vazios
| Tela | Chave | CTA |
|------|------|-----|
| Pedidos | `account.orders.empty.*` | Ir para a loja |
| Histórico | `account.history.empty` | Procurar solicitações antigas |
| Mensagens | `account.messages.empty` | Escrever |
| Endereços | `account.addresses.empty` | Adicionar |
| Equipe | `account.team.empty` | Convidar |
| Dashboard | `account.dashboard.allClear` | — |
| Admin clientes (filtro sem resultado) | `admin.customers.empty` | Limpar filtros |
| Admin outbox vazia | `admin.emailOutbox.empty` | — |

---

## 5. Modelo de dados e migrações

| # | Arquivo | Conteúdo |
|---|---------|----------|
| M1 | `2026120901_customer_accounts_core.sql` | perfis, empresas, membros, convites, endereços, consentimentos, auditoria, `customer_submission_links`, helpers, RLS |
| M2 | `2026120902_customer_orders.sql` | pedidos, itens, versões, eventos, mensagens, RPCs, RLS, triggers |
| M3 | `2026120903_account_identity_guard.sql` | drop `"Users insert own profile"`, triggers `account_identity_guard` (ambos os lados, sem bypass de service role), RPC `account_identity_for_email`, reforço de `cms_protect_profile_columns` |
| M4 | `2026120904_customer_storage.sql` | bucket privado `customer-documents` + policies |
| M5 | `2026120905_cms_customer_views.sql` | `cms_saved_views` (visões salvas do admin), `cms_customer_notes` |
| M6 | `2026120906_customer_email_outbox.sql` | `customer_email_outbox` (fila), RPC `email_outbox_claim_batch`, índices, RLS (service role only) |

### 5.1 Tabelas (M1)
| Tabela | Colunas principais | Índices/constraints |
|--------|-------------------|---------------------|
| `customer_profiles` | `id pk → auth.users cascade`, `country_code char(2) not null`, `full_name`, `phone_e164`, `job_title`, `locale`, `status (active,disabled,deleted)`, `notify_order_updates`, `notify_messages`, `marketing_opt_in`, `marketing_opt_in_at`, `completeness_email_sent_at`, `first_login_at`, `deleted_at`, timestamps | — |
| `customer_companies` (conta comercial: empresa **ou** pessoa física) | `id`, `account_type (company,individual)`, `legal_name`, `trade_name`, `country_code`, `tax_id` (normalizado), `tax_id_type (cnpj,cpf,ein,vat,uscc,rfc,other)`, `tax_id_label`, `registration jsonb` (extras por país), `website`, `phone_e164`, `default_currency`, `status (active,blocked)`, `crm_account_id`, `completed_at`, `created_by`, timestamps | `unique (country_code, tax_id_type, tax_id) where tax_id is not null`; índice `lower(legal_name)`, `country_code`, `status` |
| `company_members` | `company_id`, `user_id`, `role (owner,admin,buyer,viewer)`, `status (active,removed)`, `invited_by`, timestamps | pk `(company_id,user_id)`; trigger último owner |
| `company_invites` | `id`, `company_id`, `email citext`, `role`, `token_hash unique`, `expires_at`, `accepted_at`, `accepted_by`, `invited_by`, `created_at` | índice parcial pendentes |
| `customer_addresses` | `id`, `company_id`, `label`, `kind (billing,shipping,both)`, `recipient_name`, `line1`, `line2`, `district`, `city`, `state_code`, `postal_code`, `country_code`, `phone_e164`, `is_default_billing`, `is_default_shipping`, `validated_rule_version text`, timestamps | trigger 1 default por tipo |
| `customer_consents` | `id`, `user_id`, `kind (privacy,terms,marketing,quote_acceptance)`, `version`, `granted`, `ip_hash`, `created_at` | índice `(user_id, kind, created_at desc)` |
| `customer_audit_log` | `id`, `actor_type (customer,staff,system)`, `actor_id`, `actor_label`, `company_id`, `action`, `target_type`, `target_id`, `meta`, `ip_hash`, `created_at` | append-only |
| `customer_submission_links` | `user_id fk`, `submission_id fk cms_form_submissions`, `linked_at` | pk `(user_id, submission_id)`; índice `submission_id` |

Helpers SECURITY DEFINER (`revoke from public; grant to authenticated`): `customer_company_ids()`, `customer_has_company_role(uuid, text[])`, `is_customer()`.

### 5.2 Tabelas (M2 e M6)
| Tabela | Colunas / ajustes |
|---|---|
| `customer_orders` | + `account_type` snapshot, `billing_address jsonb`, `shipping_address jsonb`, `country_rule_version text`; `payment_status`/`fulfillment_status` reservados |
| `customer_order_items` | snapshot imutável |
| `customer_quote_versions` | `valid_until` default por `shopConfig.rfq.quoteValidityDays`; `published_by_label` (nome do vendedor) |
| `customer_order_events` | `actor_label` = nome do staff (sem e-mail) |
| `customer_order_messages` | `author_label` = nome do staff; `read_by_staff_at` |
| **`customer_email_outbox` (M6)** | `id`, `to_email citext`, `to_user_id uuid null`, `template text`, `locale`, `params jsonb` (sem PII além de referência/nome do vendedor/datas), `priority smallint` (1 maior), `dedupe_key text unique null`, `status (queued,sending,sent,failed,cancelled)`, `attempts int`, `next_attempt_at`, `last_error text` (sem conteúdo), `provider text`, `provider_message_id`, `sent_at`, `created_at` | índices `(status, priority, next_attempt_at)`, `(to_user_id)`; purge `sent` > 30 d via cron |

### 5.3 RLS (por comando; `enable + force row level security`; staff via service role)
| Tabela | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| `customer_profiles` | `id = auth.uid()` | nenhum (bootstrap) | própria linha; trigger congela `status`, `country_code`, `marketing_*`, `deleted_at` | nenhum |
| `customer_companies` | membro | nenhum (RPC) | owner/admin; trigger congela `status`, `crm_account_id`, `created_by`, `country_code` | nenhum |
| `company_members` | membro | nenhum | owner/admin sobre outro usuário; trigger último owner | nenhum |
| `company_invites` | owner/admin (API omite `token_hash`) | nenhum | nenhum | owner/admin |
| `customer_addresses` | membro | ≥ buyer | ≥ buyer | ≥ buyer |
| `customer_consents` | próprio | nenhum (RPC) | nenhum | nenhum |
| `customer_audit_log` | `actor_id = auth.uid()` | nenhum | nenhum | nenhum |
| `customer_submission_links` | `user_id = auth.uid()` | nenhum | nenhum | nenhum |
| `customer_orders` / `_items` / `_quote_versions` (não draft) / `_events` | membro | nenhum | nenhum (RPC) | nenhum |
| `customer_order_messages` | membro | ≥ buyer, `author_type='customer'`, `author_id = auth.uid()`, pedido não closed | só `read_by_customer_at` | nenhum |
| `cms_saved_views` | `user_id = auth.uid()` ou `shared = true` e `is_active_cms_user()` | `is_active_cms_user()` e `user_id = auth.uid()` | própria | própria |
| `cms_customer_notes` | `is_active_cms_user()` | `is_active_cms_user()` | autor ou admin | autor ou admin |
| `customer_email_outbox` | **nenhuma policy** (service role only) | nenhum | nenhum | nenhum |
| `storage.objects` (`customer-documents`) | membro pelo prefixo `company/{id}/` | nenhum | nenhum | nenhum |

### 5.4 RPCs
| RPC | Chamador | Regras |
|---|---|---|
| `customer_create_company(p jsonb)` | API | `is_customer()`; validação de regras de país na API (TS registry é a fonte); a RPC checa integridade/unicidade |
| `customer_update_country(p_country)` | API | Revalida documentos/endereços; limpa `completed_at` |
| `customer_record_consent(...)` | API | — |
| `customer_create_order(p jsonb)` | **service role** | Transação: pedido + itens + evento + `cms_form_submissions` |
| `customer_order_transition(order_id, action, payload)` | API / service role | Matriz 3.4; sincroniza inbox 5.6; eventos com `actor_label` |
| `customer_publish_quote_version(...)` | **service role** | supersede + publish + status |
| `customer_link_history()` | **service role** | Preenche `customer_submission_links` |
| `customer_invite_member` / `customer_accept_invite` | API | hash sha256; `auth.email() = invite.email` |
| `customer_delete_account()` | API | 3.8 (inclui `cancelled` na outbox) |
| `customer_expire_quotes(reminder_days int)` | **service role** (cron) | expira e devolve lembretes T-`reminder_days` (apenas enfileira) |
| `email_outbox_claim_batch(p_limit int)` | **service role** (worker) | `select … for update skip locked` dos `queued` com `next_attempt_at <= now()` por prioridade; marca `sending`; retorna lote |
| `account_identity_for_email(p_email)` | **service role** | `'customer'|'staff'|'none'` |

### 5.5 Triggers
`set_updated_at`; último owner; default de endereço; congelamento de colunas sensíveis; `customer_orders.status` só via RPC; **`account_identity_guard` sem bypass** (M3).

### 5.6 Mapeamento de status (pedido → inbox)
| `customer_orders.status` | `cms_form_submissions.status` | Rótulo público no Histórico |
|---|---|---|
| submitted | new | "Received" |
| under_review, revision_requested | in_progress | "In review" |
| quoted | replied | "Replied" |
| accepted, in_production, shipped, delivered | converted | "Closed – won" |
| declined, expired, cancelled, closed | archived | "Closed" |
| — | spam | não exibido |

### 5.7 Hardening (M3)
Drop da policy de auto-insert; triggers de identidade bidirecionais (aplicam-se inclusive a service role); teste vitest lendo o SQL (padrão `profile-privilege-guard-migration.test.ts`).

### 5.8 Histórico (sem backfill de pedidos)
Vinculação por usuário no bootstrap e sob demanda; nenhuma criação de `customer_orders`. Script somente leitura opcional `scripts/report-claimable-quotes.mjs`.

---

## 6. APIs / rotas de servidor
Padrão: `isSameOrigin` → `readBoundedJson` → `zod` → `getUser()` → `requireCustomer()` → RLS/RPC → `noStore`. Validações de país via `src/lib/account/countries` **no servidor**. **Nenhuma rota envia e-mail inline**: chama `enqueueEmail()`.

| Rota | Auth | Efeito |
|---|---|---|
| `POST /api/account/bootstrap` | sessão | identidade (409 `staff_account`), cria perfil, `app_metadata`, consentimento, `customer_link_history()` |
| `POST /api/account/auth/logout` | sessão | signOut |
| `GET /api/account/me` | sessão | perfil, contas, `completeness`, contadores, `authFlags` |
| `POST /api/account/auth/password/{set,signin,reset}` (flag) | — | 404 com flag off; HIBP k-anonymity; rate limit |
| `GET /api/account/auth/oauth/[provider]` (flag) | — | `signInWithOAuth`; 404 com flag off |
| `PATCH /api/account/profile`, `POST /api/account/profile/country`, `POST /api/account/consents` | sessão | — |
| `POST /api/account/company`, `PATCH /api/account/company/[id]`, `.../addresses` CRUD, `.../team/*`, `POST /api/account/team/accept` | conforme papel | validação por país; convites enfileiram e-mail |
| `GET /api/account/orders`, `GET .../[id]`, `POST .../transition`, `GET/POST .../messages`, `GET .../documents/[versionId]`, `POST .../reorder` | membro / ≥ buyer | transições/mensagens enfileiram e-mails |
| `GET /api/account/history`, `GET .../[submissionId]`, `POST .../relink`, `POST .../[submissionId]/reorder` | sessão | projeção segura via service role |
| `GET /api/account/privacy/export`, `POST /api/account/privacy/delete`, `GET /api/account/privacy/info` | sessão / — | exportação inclui histórico |
| **`POST /api/shop/rfq`** | sessão se `requireAccount` | 401 `auth_required`; 400 `profile_incomplete`; `isSameOrigin`; captcha; itens vs catálogo; RPC; `scheduleCrmForward`; `enqueueEmail(rfqReceived)`. Com `requireAccount=false`: fluxo anônimo atual |
| `POST /api/cron/email-outbox` (**a cada 5 min**) | `CRON_SECRET` | `email_outbox_claim_batch(EMAIL_BURST_MAX)` respeitando `EMAIL_HOURLY_BUDGET` (contagem de `sent` na última hora), envia via adaptador, grava resultado/backoff; `maxDuration` 60 s |
| `POST /api/cron/customer-quotes-expiry`, `POST /api/cron/customer-completeness-reminder`, `POST /api/cron/purge-customer-invites`, `POST /api/cron/purge-email-outbox` | `CRON_SECRET` | só enfileiram (com `dedupe_key`), purge |
| `POST /api/integrations/crm/orders/status` (v2) | HMAC | pendente 15.12 |

Admin (`cmsGuard("customers", …)`; outbox sob `settings`):
| Rota | Ação |
|---|---|
| `GET /api/cms/customers…`, `GET/PATCH /api/cms/customers/[companyId]`, sub-recursos (members, addresses, orders, history, messages, activity, notes), `GET /api/cms/customers/export` | view/edit |
| `GET/POST/PATCH/DELETE /api/cms/saved-views` | view |
| `GET /api/cms/orders…`, `POST .../transition`, `POST .../quote-versions`, `POST .../messages`, `PATCH .../assignee` | view/edit |
| `GET/PATCH /api/cms/shop-config` + `rfq.{requireAccount,quoteValidityDays,quoteReminderDays}` | settings edit |
| `GET/PATCH /api/cms/settings` + `privacy.dpoEmail` | settings edit |
| `GET /api/cms/email-outbox/stats`, `GET /api/cms/email-outbox?status`, `POST /api/cms/email-outbox/[id]/retry`, `POST .../cancel` | settings view/edit |
| `POST /api/cms/users` → 409 `customer_account` | — |

---

## 7. Admin: módulo Customers (uma das áreas mais usadas)

### 7.1 Permissões por papel (módulo `customers`)
| Papel | view | create | edit | delete | publish |
|---|---|---|---|---|---|
| super_admin, admin | ✓ | ✓ | ✓ | ✓ | ✓ |
| editor | ✓ | ✓ (convidar membro, nota) | ✓ (status pedido, mensagens, endereços) | — | ✓ |
| viewer | ✓ | — | — | — | — |
| recruiter | — | — | — | — | — |
Overrides via `permission_overrides` (super_admin). Ações sensíveis geram `cms_audit_logs`. Painel "E-mail outbox" fica no módulo `settings` (admin+).

### 7.2 Lista `/admin/customers`
```
┌ Customers ───────────────────────────────────────────────── [+ Invite customer] ┐
│ [🔍 Search name, tax id, e-mail, reference…  (/)]  Views: [All] [Incomplete] [Blocked] [Open RFQs] [＋ Save view] │
│ Filters: Country ▾  Type ▾ (company/individual)  Status ▾  Completeness ▾  Has open orders ☐  Created ▾   Columns ▾ │
│ ┌──┬────────────────────────┬────┬──────────┬───────────┬────────┬──────────┬──────────┬────────┐│
│ │☐ │ Customer               │ CC │ Tax ID   │ Type      │ Members│ Open RFQs│ Last act.│ Status ││
│ ├──┼────────────────────────┼────┼──────────┼───────────┼────────┼──────────┼──────────┼────────┤│
│ │☐ │ ACME Ltda              │ BR │ ••••0001-90│ Company │ 3      │ 2 ●      │ 2 h ago  │ Active ││
│ │☐ │ João Silva             │ BR │ ••••.123-45│ Individ.│ 1      │ 0        │ 3 d ago  │ Incompl││
│ │☐ │ Blumen GmbH            │ DE │ DE•••••789 │ Company │ 2      │ 1        │ 1 w ago  │ Active ││
│ └──┴────────────────────────┴────┴──────────┴───────────┴────────┴──────────┴──────────┴────────┘│
│ Bulk: [Export CSV] [Add tag]      ← 1–50 of 1.284 →     Row hover: [Open] [New message] [Block]  │
└───────────────────────────────────────────────────────────────────────────────────────────────────┘
Mobile: cards (nome, país, tipo, status, RFQs abertos) + filtros em Sheet; busca no topo.
```
- Visões salvas: `cms_saved_views (id, user_id, scope, name, filters jsonb, columns jsonb, sort, shared bool)`; visões "padrão" em código; URL reflete filtros, compartilhável.
- Colunas configuráveis; densidade compacta; ordenação por cabeçalho.
- Teclado: `/` busca, `j/k` linhas, `Enter` abre, `Esc` fecha, `?` atalhos.
- Documentos **mascarados** na lista; completos só no detalhe com `edit`; auditoria em cópia/edição.

### 7.3 Detalhe `/admin/customers/[companyId]`
```
┌ ← Customers   ACME Ltda · BR · Company · Active   [Message] [Block] [Open CRM ↗] [⋯] ┐
│ Quick facts: 3 members · 2 open RFQs · last order 02 Dec · completeness 100% · owner Maria │
│ [Overview] [Company & documents] [Contacts / team] [Addresses] [Orders & RFQs] [Quote history] [Messages] [Activity] [Notes] │
│ ── Overview ── Needs action · Recent orders · Internal notes                                       │
│ ── Company & documents ── legal/trade name · country · type · CNPJ ✓ · IE · extras · [Edit]       │
│ ── Contacts / team ── name · role · last login · invite pending · [Resend] [Remove] [Change role] │
│ ── Addresses ── cards por tipo, formato do país                                                   │
│ ── Orders & RFQs ── status, assignee, total, validade → /admin/orders/[id]                        │
│ ── Quote history ── versões publicadas (vN, total, validade, resultado, por quem)                  │
│ ── Messages ── todas as threads da empresa, responder inline                                      │
│ ── Activity ── customer_audit_log + cms_audit_logs + e-mails enviados (outbox, sem corpo)          │
│ ── Notes ── notas internas (cms_customer_notes), nunca visíveis ao cliente                         │
└──────────────────────────────────────────────────────────────────────────────────────────┘
Mobile: abas roláveis; ações em menu `⋯`; tabelas → cards.
```
- Ações rápidas no cabeçalho e por linha; `Cmd/Ctrl+K` busca clientes/pedidos; Sheet de pré-visualização (desktop ≥ lg).

### 7.4 `/admin/orders` e `/admin/orders/[id]`
Mesmo padrão (visões `scope='orders'`, strip "Precisa de ação"); detalhe com itens, timeline, publicar versão (PDF, linhas, total, validade pré-preenchida), mensagens (assinatura = nome do staff), assignee, links para lead e cliente. `LeadDetail` vinculado: banner + status desabilitado. Dashboard: card "Pedidos aguardando ação".

### 7.5 Configurações
`shopConfig`: seção "Quotes & accounts" (`requireAccount`, `quoteValidityDays` 1–120, `quoteReminderDays` 0–30). Settings gerais: `privacy.dpoEmail` (default `info@oboya-horticulture.com`). **Painel "E-mail outbox"**: fila atual, enviados/falhos nas últimas 24 h, idade do item mais antigo, orçamento/hora em uso, lista filtrável (template, status, destinatário mascarado), ações retry/cancel, aviso amarelo se fila > 200 ou falhas > 5/h, aviso vermelho se o provedor retornou erro de autenticação/suspensão.

---

## 8. Notificações e e-mails
| Evento | Para | Canal | Prioridade na fila | Conteúdo (sem preços/itens; link + referência) |
|---|---|---|---|---|
| RFQ enviado | criador | e-mail + evento | 2 | "Recebemos sua solicitação {ref}" |
| Cadastro incompleto 24 h+ | titular | e-mail (cron, 1×, `dedupe_key`) | 5 | campos faltantes (nomes, não valores) |
| Versão publicada | membros ≥ buyer com `notify_order_updates` | e-mail + badge | 2 | "Cotação {ref} disponível até {date} — {salesName}" |
| Expira em T-`quoteReminderDays` | idem | e-mail (cron, `dedupe_key`) | 4 | lembrete |
| Expirada | idem | evento | — | — |
| Revisão/mensagem do cliente | assignee ou `CUSTOMER_NOTIFY_STAFF_EMAIL` | e-mail interno + badge | 3 | link admin |
| Mensagem do staff | membros com `notify_messages` | e-mail + badge | 3 | "Nova mensagem de {salesName} em {ref}" |
| Aceite/recusa | cliente + staff | e-mail | 2 | — |
| Convite | convidado | e-mail | 2 | token 7 d |
| Exclusão/exportação | titular | e-mail | 1 | confirmação + contato do encarregado |
| OTP, troca de e-mail, reset (flag) | titular | **Supabase Auth → SMTP `login@`** (fora da fila) | — | templates com `{{ .Token }}` |

Regras: templates em `src/lib/email/templates/*.ts` (HTML + texto), i18n `emails` no idioma do destinatário; rodapé com aviso de privacidade e encarregado; **todas as rotas apenas enfileiram**; worker envia dentro do orçamento; falha de enfileiramento nunca quebra a requisição; link sempre exige login; **nunca** marketing/newsletter por esta infra; agrupamento: até 3 eventos do mesmo pedido para o mesmo destinatário em 10 min viram 1 e-mail (`dedupe_key` por janela) para poupar cota.

---

## 9. UX/UI

### 9.1 Identidade visual
Tokens `oboya-*`, cards `rounded-2xl border-border/60 bg-white shadow-[var(--shadow-card)]`, tipografia de `src/components/ui/typography.ts`, primitivos `ui/*`. Badges de status com ícone + texto. Alvos ≥ 44 px, `dvh`, barra sticky mobile.

### 9.2 Wireframes

**Login (país primeiro) → OTP → passo leve**
```
┌──────────────────────────────┐ ┌──────────────────────────────┐ ┌──────────────────────────────┐
│ ← Shop                       │ │ Enter the 6-digit code        │ │ Almost there                 │
│ Sign in or create account    │ │ sent to m***@acme.com  Edit   │ │ Your name  [Maria Souza    ] │
│ Country  [🇧🇷 Brazil      ▾] │ │ [4][8][2][_][_][_]            │ │ I'm buying as                │
│ Work e-mail                  │ │ inputmode=numeric · paste ok  │ │ (•) A company ( ) Myself     │
│ [you@company.com           ] │ │ [■ Verify and continue      ] │ │ Company name [ACME Ltda    ] │
│ [Turnstile]                  │ │ Resend code (29 s) · aria-live│ │ Phone (+55) [11 9____-____ ] │
│ [■ Send code               ] │ └──────────────────────────────┘ │ You can add CNPJ and address │
│ ─ flags on: ─────────────── │                                  │ later, before your first RFQ │
│ [Continue with Google]       │                                  │ [■ Continue                ] │
│ [Continue with Microsoft]    │                                  └──────────────────────────────┘
│ Use password instead         │
│ No password needed. Privacy ↗│
└──────────────────────────────┘
```

**Dashboard com banner de completude**
```
┌ My account ─────────────────────────────────────────────────────┐
│ [Overview] [Orders] [Company] [Team] [Profile]                  │
│ ┌ Complete your registration (2 missing) ─────────────────────┐ │
│ │ To send quote requests in Brazil we still need: CNPJ,       │ │
│ │ billing address.                      [Complete now]        │ │
│ └─────────────────────────────────────────────────────────────┘ │
│ ┌ Action needed ──────────────────────────────────────────────┐ │
│ │ ● Quote OBOYA-BR-128 ready · valid until 15 Dec   [Review]  │ │
│ └─────────────────────────────────────────────────────────────┘ │
│ Recent requests · See all →   (cards)                           │
└─────────────────────────────────────────────────────────────────┘
```

**Checkout com gate e completude inline**
```
┌ Request a quotation ─────────────────────────────┐
│ Items (12) …                                     │
│ ┌ Your details ──────────────────────────────┐   │
│ │ Signed in as maria@acme.com · ACME Ltda    │   │
│ │ ⚠ Missing for Brazil: CNPJ, billing address│   │
│ │ CNPJ [__.___.___/____-__]  ✓ valid         │   │
│ │ Billing address: CEP [_____-___] UF ▾ …    │   │
│ │ [Save and continue]                        │   │
│ └────────────────────────────────────────────┘   │
│ [■ Send request]  (disabled until complete)      │
└──────────────────────────────────────────────────┘
```

**Pedidos: abas Pedidos / Histórico**
```
[Orders (3)] [History (5)]        [All ▾] [Search…]
History card: OBOYA-BR-087 · Replied · 8 items · 14 Mar 2026 · "Sent before you had an account"
             [View details] [Request again]
```

**Detalhe do pedido** — timeline `<ol>`, versão, mensagens, barra sticky, `actor_label` = nome do vendedor.

**Empresa & documentos (campos por país)**
```
Country  Brazil (change)        Account type  Company
Legal name [ACME Ltda]          Trade name [ACME]
CNPJ [12.345.678/0001-90] ✓     IE [123.456.789.000] (optional)
Currency [BRL ▾]  Website [ ]   Phone [+55 11 …]
— for US: EIN (optional) · State ▾ · Resale certificate (optional)
— for DE: VAT ID [DE•••••••••] format-checked · (VIES check in v2)
— for CN: USCC [18 chars] ✓     — for MX: RFC [12/13] ✓   — other: Tax ID + label
```

**Privacidade `/account/privacy`**
```
Privacy & data
┌ Your consents ── Privacy notice v3 (accepted 09 Dec 2026) · Marketing: off [toggle] ┐
┌ Where your data is stored ─────────────────────────────────────────────────────────┐
│ Hosted by Supabase in the United States (AWS us-west-2). International transfer   │
│ safeguarded by Supabase's Data Processing Addendum (standard contractual clauses).│
│ Other processors: Simply.com (e-mail), Cloudflare Turnstile, Vercel, CRM. Read more ↗│
└───────────────────────────────────────────────────────────────────────────────────┘
┌ Your rights ── [Download my data (JSON)]  [Delete my account]                     ┐
│ Data protection officer: info@oboya-horticulture.com                              │
└───────────────────────────────────────────────────────────────────────────────────┘
```

**Admin — E-mail outbox (settings)**
```
E-mail outbox          Provider: smtp (smtp.simply.com) · Budget 100/h · used 37
Queue 12 · Sent 24h 310 · Failed 24h 2 · Oldest queued 4 min   [Pause sending] [Drain now]
[All ▾] [Template ▾] [Status ▾]  (destinatário mascarado m***@acme.com)  [Retry] [Cancel]
```

### 9.3 Acessibilidade
OTP `one-time-code`; erros com sumário focado; `aria-live`; timeline `<ol aria-current>`; máscaras não bloqueiam colagem; selects de estado com busca; `prefers-reduced-motion`; contraste AA.

### 9.4 i18n
Namespaces novos `account`, `emails`; alterações em `checkout`, `shop`, `nav`, `legalPage`, `admin`. Rótulos de documentos por país traduzíveis (`account.countries.<CC>.documents.<id>`); nomes de estados no registro. Textos longos: `min-w` + `whitespace-normal`.

---

## 10. Checklist de segurança (testável)
| # | Item | Como verificar |
|---|------|----------------|
| S1 | Cliente não acessa `/admin/**` nem `/api/cms/**` | e2e redirect `/en/account`; `GET /api/cms/forms` → 403 |
| S2 | Cliente não cria `cms_user_profiles` | SQL como `authenticated` → 42501; teste de texto M3 |
| S3 | **Bloqueio bidirecional** | SQL service role: inserts cruzados → `account_type_conflict`; Casdoor callback → `error=customer_account`; `POST /api/cms/users` → 409 |
| S4 | Admin não passa por `requireCustomer()` | unit `staff_account` |
| S5 | Nunca `getSession()` para autorizar | grep → 0 |
| S6 | RLS deny-by-default | `supabase/tests/customer_rls.sql` |
| S7 | Histórico sem vazamento | 404 para submissão não vinculada; projeção sem `meta`/`ipHash`/notas |
| S8 | `app_metadata` só por service role | grep + teste bootstrap |
| S9 | Origin check em mutations | unit por rota |
| S10 | Captcha: **Supabase Auth CAPTCHA ON** (Turnstile secret no Supabase); widget Cloudflare **Invisible** (`interaction-only`, sem espaço); **as duas chaves na Vercel obrigatórias** (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`). Nossas rotas só repassam o token ao GoTrue (uso único, sem verificação dupla): `signInWithOtp` (`/api/account/auth/send-code`: criar, código, esqueci a senha, reenviar), `signInWithPassword` (login cliente com widget invisível, login admin, troca de senha admin), `resetPasswordForEmail` (esqueci admin; `redirectTo` de `NEXT_PUBLIC_SITE_URL`). `verifyTurnstile` próprio (hostname + `action`) só no RFQ anônimo. Actions: `send-code`, `account-signin`, `admin-signin`, `admin-forgot`, `admin-password`, `rfq`. Rate limit compartilhado em DB (`bump_rate_limit`) por IP e por e-mail; admin exige perfil `cms_user_profiles` ativo ou `account_type=staff` | Sem token em runtime hospedado → 400 `captcha` sem chamar Supabase; `captcha_failed` do GoTrue → 400 `captcha`; não-staff → signOut local + 401 genérico; limite por e-mail (send-code só e-mail) → 429; resposta uniforme (testes `send-code.test.ts`, `cms/auth/__tests__/routes.test.ts`, `password.test.ts`, `security/__tests__/turnstile.test.ts`, `auth-helpers.test.ts`) |
| S11 | Rate limits (OTP, bootstrap, RFQ, mensagens 20/h, export 3/dia, relink 5/dia) | unit |
| S12 | Enumeration-safe | mensagens únicas |
| S13 | Cookies `HttpOnly; Secure; SameSite=Lax` | Playwright |
| S14 | `safeAccountNext` | unit |
| S15 | Documentos privados | bucket privado; URL 60 s; outra empresa → 404 |
| S16 | Sem segredos `NEXT_PUBLIC_` (exceto Turnstile site key); `SMTP_PASSWORD`/`RESEND_API_KEY` só server | grep `.env.example` e `"use client"` |
| S17 | Sem PII em URLs/logs; documentos mascarados; outbox guarda só template+params, `last_error` sem conteúdo | revisão + unit `maskTaxId` + unit do worker |
| S18 | Validação de país no servidor | unit |
| S19 | Flags off ⇒ rotas 404 e UI oculta | unit/e2e |
| S20 | Senha ≥ 9 + HIBP (login, criação, reset); `has_password` só em `app_metadata` via service role (nunca `user_metadata`); criar/trocar exige login recente; OAuth `redirectTo` allow-list | unit (`password.test.ts`, `routes.test.ts`) |
| S21 | Auditoria de ações sensíveis | consulta logs |
| S22 | Revogação em troca de e-mail/exclusão | e2e 2 contextos |
| S23 | PDFs/anexos validados | unit |
| S24 | Service role nunca em `"use client"` | grep |
| S25 | `requireAccount=false` volta ao fluxo anônimo validado | unit nos dois modos |
| S26 | **E-mail:** `nodemailer` só em `server-only` + `runtime="nodejs"`; `secure=false, requireTLS=true` (STARTTLS 587), `tls.minVersion TLSv1.2`; host fixo `smtp.simply.com` (nunca `websmtp`); `From` = `SMTP_USER`; worker respeita `EMAIL_HOURLY_BUDGET`/`EMAIL_BURST_MAX`; nenhuma rota chama o transporte diretamente; cron com `CRON_SECRET`; sem header injection (nodemailer sanitiza; validar `to` com `isValidEmail`) | unit do adaptador (transporte mockado), unit do worker (orçamento, backoff, `skip locked`), grep `createTransport` fora de `src/lib/email/providers` → 0 |
| S27 | `customer_email_outbox` sem policies `authenticated` | SQL |
| S28 | security-reviewer obrigatório | diff toca supabase/security/api/auth/.env.example |

---

## 11. Checklist de navegabilidade e mobile
- [ ] 360×640: login, gate + completude, dashboard, pedidos/histórico, detalhe, empresa/documentos, endereços, equipe, privacidade — sem overflow, alvos ≥ 44 px.
- [ ] Máscaras com `inputmode`, colagem e autofill.
- [ ] Barra sticky com `safe-area-inset-bottom`; Sheets `dvh`.
- [ ] Tabs/chips roláveis; ShopHeader com 3 ícones em 360 px.
- [ ] Voltar no OTP preserva e-mail/país; gate não limpa carrinho.
- [ ] Admin: lista vira cards < `md`, filtros em Sheet, detalhe com abas roláveis; outbox legível no mobile.
- [ ] Skeletons, `loading.tsx`, `error.tsx`.
- [ ] Lighthouse mobile a11y ≥ 90; e2e cobre login mock, gate, completude, admin customers.

---

## 12. LGPD / GDPR
| Tema | Implementação |
|---|---|
| Base legal | Conta/RFQ: contrato/pré-contrato; marketing: consentimento versionado (e **nunca enviado por esta infra**); retenção de pedidos/aceites: obrigação legal (5 anos) |
| Aviso de privacidade | `PRIVACY_NOTICE_VERSION` no bootstrap; **nova versão obrigatória** nesta entrega → re-aceite via banner |
| **Transferência internacional (decidido)** | Supabase em **`us-west-2` (AWS Oregon, EUA)**; fundamento **LGPD art. 33, II** e **GDPR cap. V** (SCCs do DPA público da Supabase — https://supabase.com/legal/customer-resources/data-processing-addendum — aceito pelos termos). Aviso divulga a transferência, nomeia a Supabase como operadora e cita o DPA/SCCs. Resumo em `/account/privacy` e link no aceite do bootstrap |
| **Encarregado / DPO (decidido)** | **`info@oboya-horticulture.com`** (setting `privacy.dpoEmail`); em `/account/privacy`, aviso legal, rodapé de e-mails, confirmações de exportação/exclusão. Pedidos não self-service atendidos pelo admin com `cms_audit_logs` |
| Direitos do titular | Exportação JSON (inclui histórico), retificação, exclusão com anonimização, canal do encarregado |
| Minimização | Cadastro leve; documentos só antes do 1º RFQ; CPF só `individual`; mascaramento; outbox sem corpo de e-mail armazenado |
| Operadores (processors) | Supabase (EUA, DPA público); **Simply.com (Dinamarca/UE) — e-mail transacional e OTP**, dados: endereço de e-mail do destinatário, assunto e corpo em trânsito; Cloudflare Turnstile; Vercel; CRM. Se Resend for ativado (16.5), adicionar como operador nos EUA |
| ROPA | `docs/privacy/customer-accounts-ropa.md` (T5c) |
| Retenção | Convites 30 d; outbox `sent` 30 d; `customer_submission_links` removidos na exclusão; `auth.users` purgado; pedidos/aceites 5 anos |

**Conteúdo mínimo da nova versão do aviso (texto de Patrick/jurídico; builder expõe estrutura/placeholders):** finalidades; bases legais; categorias (inclui documentos fiscais/CPF); operadores e transferência internacional para os EUA (Supabase, DPA/SCCs); retenção; direitos e canal do encarregado; cookies de sessão.

---

## 13. Testes e observabilidade
| Camada | O que |
|---|---|
| Unit | registro de países; `safeAccountNext`; lifecycle; mapeamento; `maskTaxId`; templates (sem PII, rodapé DPO); `requireCustomer`; rotas `/api/account/*`; `/api/shop/rfq` (todos os modos); identidade; migrações M3/M6 (texto); **adaptador de e-mail** (seleção por env, transporte mockado, config TLS/host), **worker da outbox** (orçamento/hora, burst, prioridade, backoff, `dedupe_key`, agrupamento, cancelamento na exclusão) |
| RLS (SQL) | `supabase/tests/customer_rls.sql` + identidade + outbox sem acesso `authenticated` |
| e2e | login, gate + completude, pedidos + histórico, privacidade, admin customers, admin orders, admin outbox (mock stats); flags off |
| Observabilidade | logs sem PII; Analytics `rfq_gate_shown/completed`, `profile_completeness_blocked`; **alertas:** `failed` > 5/h, fila > 200, item mais antigo > 2 h, erro de auth/suspensão SMTP (string do provedor mapeada para código), cron ausente 48 h; 5xx em `/api/account/**` |

---

## 14. Fases de entrega e tarefas

Áreas declaradas: `src/app/[locale]/account/**`, `src/components/account/**`, `src/lib/account/**`, `src/app/api/account/**`, `src/lib/email/**`, `src/app/auth/account/**`, `src/hooks/useAccountSummary.ts`, `docs/privacy/**` → **builder-shop**. `src/app/admin/(dashboard)/{customers,orders}/**`, `src/components/admin/{customers,orders,saved-views,email-outbox}/**`, `src/app/api/cms/{customers,orders,saved-views,email-outbox}/**`, `src/lib/cms/shop-config/*`, settings `privacy.dpoEmail`, `src/app/api/cms/users` (409), Casdoor callback check → **builder-admin**. Tipos compartilhados em `src/lib/account/types.ts`, registro de países em `src/lib/account/countries/**` e tipos da outbox em `src/lib/email/types.ts` (criados nas T2/T6 antes das tarefas admin que os consomem).

Estimativa: S (≤ ½ dia), M (1–2 dias), L (3–5 dias), XL (> 5 dias).

### Fase 1 — MVP
| # | Task | Agent | Files | parallel | Est. |
|---|------|-------|-------|----------|------|
| 1 | Migrações M1–M6 + `supabase/tests/customer_rls.sql` + testes de texto M3/M6 | builder-shop | `supabase/migrations/2026120901..06_*.sql`, `supabase/tests/customer_rls.sql`, `src/lib/cms/__tests__/{account-identity-guard,email-outbox}-migration.test.ts` | no | L |
| 2 | Fundamentos: registro de países + completude + máscaras (testes), tipos, lifecycle, `safeAccountNext`, `refreshCustomerSession` + redirect em `updateSession`, `/auth/account/callback`, DAL `requireCustomer`, `authFlags.server.ts`, `.env.example` (todas as vars novas, incl. SMTP/Resend/budget) | builder-shop | `src/lib/account/**`, `src/proxy.ts`, `src/lib/supabase/{middleware,customer-session}.ts`, `src/app/auth/account/callback/route.ts`, `src/lib/security/account-next.ts`, `.env.example` | no (após 1) | L |
| 3 | Auth UI + bootstrap: `/account/login` (país → e-mail → OTP → passo leve), Turnstile, `/api/account/{bootstrap,me,auth/logout,company,profile/country}`, `customer_link_history`, aceite de privacidade, `messages/en/account.json` + `index.ts` | builder-shop | `src/app/[locale]/account/login/**`, `src/components/account/auth/**`, `src/app/api/account/**` (parte), `messages/en/account.json`, `messages/en/index.ts` | no (após 2) | L |
| 3b | **Auth fase 2 atrás de flags (off):** senha (HIBP), OAuth Google/Microsoft, `/account/login/password`, `/account/profile/security`, 404 com flag off, testes nos dois estados, seção 16 revisada | builder-shop | `src/components/account/auth/{PasswordForm,OAuthButtons}.tsx`, `src/app/[locale]/account/{login/password,profile/security}/page.tsx`, `src/app/api/account/auth/{password,oauth}/**`, `src/lib/security/password.ts`, `messages/en/account.json` | no (após 3) | M |
| 4 | Gate no checkout + completude + RFQ autenticado + toggle `requireAccount` (+ `enqueueEmail(rfqReceived)`), testes | builder-shop | `src/components/checkout/{CheckoutPage,RfqDetailsForm,AccountGate,CompletenessCard}.tsx`, `src/contexts/shop/useRfq.ts`, `src/lib/shop/types.ts`, `src/app/api/shop/rfq/route.ts` (+tests), `src/lib/cms/server/forms.server.ts`, `messages/en/checkout.json` | no (após 3, 6) | L |
| 5a | Conta — dashboard, pedidos + **histórico**, detalhe (timeline, versões, PDF, transições, mensagens, pedir novamente) | builder-shop | `src/app/[locale]/account/{layout,page,loading,error}.tsx`, `src/app/[locale]/account/orders/**`, `src/components/account/{AccountNav,dashboard,orders,history}/**`, `src/app/api/account/{orders,history}/**`, `messages/en/account.json` | no (após 4) | XL |
| 5b | Conta — empresa/pessoa física & documentos por país, endereços, equipe/convites | builder-shop | `src/app/[locale]/account/company/**`, `src/app/[locale]/account/invite/[token]/page.tsx`, `src/components/account/company/**`, `src/app/api/account/{company,team}/**`, `messages/en/account.json` | no (após 5a) | L |
| 5c | Conta — perfil, notificações, privacidade (export, exclusão, "onde seus dados ficam", encarregado via `/api/account/privacy/info`), consentimentos, ROPA | builder-shop | `src/app/[locale]/account/{profile,privacy}/**`, `src/components/account/profile/**`, `src/app/api/account/{profile,consents,privacy}/**`, `docs/privacy/customer-accounts-ropa.md`, `messages/en/account.json` | no (após 5b) | M |
| 6 | **E-mail:** `nodemailer` (+types; justificar no report), adaptadores `smtp` (Simply: host fixo, 587, STARTTLS, TLS ≥ 1.2) e `resend` (REST) + `log`, `enqueueEmail`, **worker da outbox** (orçamento/hora, burst, prioridade, backoff, dedupe, agrupamento), templates i18n com rodapé, crons `email-outbox` (5 min), `customer-quotes-expiry`, `customer-completeness-reminder`, `purge-customer-invites`, `purge-email-outbox`, `vercel.json`, `messages/en/emails.json` + `index.ts`, tipos `src/lib/email/types.ts` | builder-shop | `src/lib/email/**`, `src/app/api/cron/{email-outbox,customer-quotes-expiry,customer-completeness-reminder,purge-customer-invites,purge-email-outbox}/route.ts`, `vercel.json`, `package.json`, `messages/en/emails.json`, `messages/en/index.ts` | yes (com 7–9; após 2) | L |
| 7 | ShopHeader: ícone conta + badge + popover; `useAccountSummary` | builder-shop | `src/components/shop/header/{ShopHeader,AccountMenu}.tsx`, `src/hooks/useAccountSummary.ts`, `messages/en/shop.json` | yes (após 3) | S |
| 8 | Navbar: "My account" só em shop/checkout/account | builder-site | `src/components/layouts/Navbar.tsx`, `messages/en/nav.json` | yes | S |
| 8b | Página legal de privacidade: estrutura da nova versão (transferência internacional EUA/Supabase/DPA, operadores incl. Simply.com, encarregado), bump `PRIVACY_NOTICE_VERSION` coordenado com T3 | builder-site | `src/components/legal/**` ou conteúdo CMS, `messages/en/legalPage.json`, `src/lib/security/privacy-notice.ts` (→ security-reviewer) | yes (após 2) | S |
| 9a | Admin fundação: módulo `customers` (types, matrix, navigation, path-module), `shopConfig.rfq.{requireAccount,quoteValidityDays,quoteReminderDays}`, setting `privacy.dpoEmail`, bloqueio de identidade (`/api/cms/users` 409, Casdoor callback), `cms_saved_views` API | builder-admin | `src/lib/cms/types/index.ts`, `src/lib/cms/permissions/*`, `src/lib/cms/navigation.ts`, `src/lib/cms/admin-path-module.ts`, `src/lib/cms/shop-config/**`, `src/lib/cms/settings/**`, `src/app/admin/(dashboard)/{marketplace,settings}/**`, `src/app/api/cms/users/route.ts`, `src/app/api/auth/casdoor/callback/route.ts`, `src/app/admin/login/**`, `src/app/api/cms/saved-views/**`, `messages/en/admin.json` | yes (após 2) | M |
| 9b | Admin Customers: lista (busca, filtros, visões salvas, colunas, teclado, CSV mascarado, preview), detalhe em 9 abas, notas, APIs | builder-admin | `src/app/admin/(dashboard)/customers/**`, `src/components/admin/{customers,saved-views}/**`, `src/app/api/cms/customers/**`, `messages/en/admin.json` | no (após 9a) | XL |
| 9c | Admin Orders: lista, detalhe (transição, publicar versão, mensagens assinadas, assignee), banner `LeadDetail`, card dashboard, APIs | builder-admin | `src/app/admin/(dashboard)/orders/**`, `src/components/admin/orders/**`, `src/app/api/cms/orders/**`, `src/components/admin/leads/LeadDetail.tsx`, `src/components/admin/dashboard/DashboardOverview.tsx`, `messages/en/admin.json` | no (após 9b) | L |
| 9d | **Admin E-mail outbox** (settings): stats, lista filtrável (destinatário mascarado), retry/cancel, pausar envio (setting `email.paused`), avisos de fila/falhas/suspensão; APIs `/api/cms/email-outbox/**` | builder-admin | `src/app/admin/(dashboard)/settings/email-outbox/**`, `src/components/admin/email-outbox/**`, `src/app/api/cms/email-outbox/**`, `messages/en/admin.json` | no (após 9c; depende dos tipos da T6) | M |
| 10 | i18n: espelhar `account`, `emails`, `checkout`, `shop`, `nav`, `legalPage`, `admin` + `index.ts` dos locales | i18n | `messages/{pt-BR,es,zh-CN}/**` | no (após todos) | M |
| 11 | e2e: login, gate + completude, pedidos + histórico, privacidade, admin customers/orders/outbox; flags off | builder-shop · builder-admin | `e2e/account-*.spec.ts`, `e2e/checkout-gate.spec.ts`, `e2e/admin-{customers,orders,email-outbox}.spec.ts` | yes (após 5c / 9d) | M |
| 12 | Review: `reviewer` + `security-reviewer` | reviewer, security-reviewer | — | no | — |

### Checklist pré-lançamento (operacional, fora do código)
- [ ] Criar caixa **`login@oboya-horticulture.com`** no Simply; configurar Supabase Auth → SMTP customizado (`smtp.simply.com:587`, STARTTLS, usuário/senha de `login@`, sender name "Oboya Shop"); "Rate limit for sending emails" ≤ 100/h; templates OTP/reset/troca de e-mail; expiração OTP 10 min.
- [ ] Vercel env: `EMAIL_PROVIDER=smtp`, `SMTP_HOST=smtp.simply.com`, `SMTP_PORT=587`, `SMTP_USER=noreply@oboya-horticulture.com`, `SMTP_PASSWORD`, `EMAIL_FROM=noreply@oboya-horticulture.com`, `EMAIL_REPLY_TO`, `EMAIL_HOURLY_BUDGET=100`, `EMAIL_BURST_MAX=20`, `CUSTOMER_NOTIFY_STAFF_EMAIL`, `CRON_SECRET`, Turnstile keys, flags de auth `false`.
- [ ] **Pendente (único item aberto de e-mail):** confirmar com o Simply que SMTP autenticado a partir de IPs externos (Vercel, Supabase) é permitido sem bloqueio e qual é o limite efetivo da conta; teste de envio real a partir de Preview (`/api/cron/email-outbox` com 1 item) e verificação de DKIM/DMARC `pass` no cabeçalho recebido (mail-tester ou Gmail "mostrar original").
- [x] SPF `v=spf1 include:spf.simply.com -all`, DKIM `simplycom1/2._domainkey`, DMARC `_dmarc` → verificados (2026-12-09).
- [ ] Migrações M1–M6 aplicadas em produção (lista em `memory/prod-pending-sql.md`); **CAPTCHA do Supabase Auth DESLIGADO** (Turnstile é verificado pelo nosso servidor; widget Cloudflare em modo "Invisible"); "secure email change" on.
- [ ] Texto final do aviso de privacidade (nova versão) publicado antes de ligar o gate.
- [ ] Alertas configurados (falhas de e-mail, fila, cron ausente).

### Fase 2 — v2
| # | Task | Agent | Files | parallel | Est. |
|---|------|-------|-------|----------|------|
| 13 | Webhook CRM de status (HMAC, idempotência) — se 15.12 confirmar | builder-shop | `src/app/api/integrations/crm/orders/status/route.ts`, `src/lib/crm/*` | yes | M |
| 14 | Listas salvas sincronizadas com favoritos | builder-shop | migração nova, `/account/lists/**` | yes | M |
| 15 | **Ativar** senha/OAuth (seção 16) | — | env/Supabase | — | S |
| 16 | Consulta CNPJ/VIES online; overrides de país no `shopConfig` | builder-shop | `src/lib/account/countries/lookups.server.ts` | yes | M |
| 17 | Centro de documentos, anexos nas mensagens, pessoa física CN | builder-shop + builder-admin | — | yes | M |
| 18 | Command palette global no admin | builder-admin | `src/components/admin/command/**` | yes | M |
| 19 | **Migração para Resend** quando volume > ~150/h (16.5): DNS SPF/DKIM, `EMAIL_PROVIDER=resend`, webhooks de bounce → outbox | builder-shop | `src/lib/email/providers/resend.server.ts`, `src/app/api/integrations/email/resend-webhook/route.ts` | yes | S |

### Fase 3 — futuro (pagamento e logística; só desenho)
`kind='purchase'`, `payment_status`, `customer_payments`, `customer_shipments`, `customer_invoices`; status `in_production → shipped → delivered`; endereços já em snapshot; frete real substitui placeholder. E-mails de pagamento/rastreio entram na mesma outbox (prioridade 1–2); nesse ponto o volume exigirá Resend (T19).

---

## i18n
Novas/alteradas chaves em `messages/en/` (`namespace.path`):
- `account.*` (novo): `account.login.{title,subtitle,country,emailLabel,emailPlaceholder,sendCode,codeTitle,codeSentTo,edit,verify,resend,resendIn,invalidCode,genericSent,noPassword,privacyLink,internationalTransferHint,usePassword,continueWithGoogle,continueWithMicrosoft}`, `account.password.*`, `account.onboarding.*`, `account.completeness.{title,body,missingOne,missingMany,cta,done,fields.*}`, `account.countries.<CC>.documents.<id>`, `account.address.*`, `account.nav.*`, `account.dashboard.*`, `account.orders.*` (+ `tabs.{orders,history}`), `account.history.{title,empty,relink,legacyHint,status.*}`, `account.order.*`, `account.status.*`, `account.timeline.*`, `account.messages.*`, `account.company.*`, `account.addresses.*`, `account.team.*`, `account.profile.*` (+ `security.*`), `account.privacy.{title,consents,export,exportHint,delete,deleteConfirm,typeEmail,dpo,dpoLabel,retention,storage.{title,body,safeguard,readMore},processors.{title,supabase,email,turnstile,vercel,crm}}`, `account.staffAccount.*`, `account.errors.*`.
- `emails.*` (novo): `emails.common.{greeting,footer,viewOrder,privacyLink,dpoContact}`, `emails.rfqReceived.*`, `emails.completeProfile.*`, `emails.quoted.*`, `emails.expiring.*`, `emails.message.*`, `emails.digest.*` (agrupamento), `emails.accepted.*`, `emails.invite.*`, `emails.deleted.*`, `emails.exported.*`.
- `checkout.gate.{title,body,signIn,continueAs,editInProfile,incompleteTitle,incompleteBody,saveAndContinue}`, `checkout.form.readOnlyHint`.
- `shop.header.{account,accountWithCount,signIn,myOrders,myCompany,signOut,completeProfile}`.
- `nav.account`.
- `legalPage.privacy.{internationalTransfer.*,processors.*,dpo.*}`.
- `admin.nav.{customers,customersList,orders,emailOutbox}`, `admin.customers.*` (lista, visões, filtros, colunas, detalhe, notas…), `admin.orders.*`, `admin.shopConfig.{requireAccount,requireAccountHint,quoteValidityDays,quoteReminderDays}`, `admin.settings.privacy.{dpoEmail,dpoEmailHint}`, `admin.emailOutbox.{title,provider,budget,used,queue,sent24h,failed24h,oldest,pause,resume,drain,retry,cancel,empty,status.*,warn.{queue,failures,authError,suspended}}`, `admin.users.errors.customerAccount`, `admin.auth.errors.customerAccount`, `admin.leads.linkedToOrder`.

---

## Acceptance criteria
- [ ] Anônimo monta carrinho; gate inline (país → OTP → passo leve); `CompletenessCard` bloqueia até completo; RFQ enviado sem perder itens; `customer_orders` + `cms_form_submissions` ligados; CRM `pending`; e-mail `rfqReceived` **enfileirado** (não enviado inline).
- [ ] `POST /api/shop/rfq`: anônimo → 401; incompleto → 400 `profile_incomplete`; sem Origin → 403; captcha só no modo anônimo (`requireAccount=false`: inválido → 400 `captcha_failed`); com sessão não há captcha; `requireAccount=false` → fluxo anônimo, sem pedido.
- [ ] Registro de países: validações server-side; E.164; tipos de conta por país; fallback.
- [ ] Bloqueio bidirecional em todos os pontos (trigger, Casdoor, `/api/cms/users`, bootstrap).
- [ ] Cliente em `/admin/login` → `/en/account`; `GET /api/cms/*` → 403; auto-insert em `cms_user_profiles` falha.
- [ ] RLS: isolamento entre empresas; viewer não aceita; UPDATE direto em status falha; histórico só do próprio; outbox inacessível a `authenticated`.
- [ ] Histórico somente leitura; "pedir novamente" funciona; nenhum pedido criado a partir dele.
- [ ] Admin publica v1 com PDF → cliente vê "Quoted", aceita → `accepted`, consentimento + auditoria, inbox `converted`, e-mails com nome do vendedor enfileirados e enviados pelo worker.
- [ ] **E-mail:** adaptador `smtp` conecta a `smtp.simply.com:587` com STARTTLS (teste com transporte mockado + 1 envio real em Preview com DKIM/DMARC `pass`); worker nunca excede `EMAIL_HOURLY_BUDGET` nem `EMAIL_BURST_MAX` (unit com relógio falso); cron de expiração com 500 lembretes não dispara burst (fila drena em várias execuções); backoff e `dedupe_key` funcionam; exclusão de conta cancela itens `queued`; `EMAIL_PROVIDER=resend` troca de implementação sem alterar chamadores; `EMAIL_PROVIDER=log` em dev.
- [ ] Admin Customers completo (visões salvas, teclado, CSV mascarado, 9 abas, bloqueio com auditoria); Admin Orders; **Admin E-mail outbox** com stats, retry/cancel, pausa e avisos.
- [ ] Flags off: sem botões/rotas de senha/OAuth; com flags on em teste, fluxos passam.
- [ ] Privacidade: `/account/privacy` com transferência internacional, operadores (incl. Simply.com) e encarregado `info@oboya-horticulture.com`; e-mails com rodapé; nova `PRIVACY_NOTICE_VERSION`; ROPA em `docs/privacy/`.
- [ ] Convites, exportação, exclusão; 4 locales; a11y; Lighthouse a11y ≥ 90.
- [ ] `security-reviewer` sem bloqueantes; lint + i18n:check + test + build + test:e2e passam.

## Risks / notes
- **Auth/RLS/API/segredos:** toca `supabase/migrations`, `src/lib/supabase`, `src/proxy.ts`, `src/app/auth/**`, `src/app/api/**`, `src/lib/security/**`, `.env.example`, Casdoor callback → `security-reviewer` obrigatório.
- **E-mail (Simply SMTP) — risco operacional alto se ignorado:** teto ~300 e-mails ou 300 destinatários / 2 h por caixa com **auto-suspensão**; proibido marketing. Mitigações obrigatórias nesta entrega: fila + orçamento (100/h default), crons que só enfileiram, caixas separadas (`noreply@` app / `login@` Supabase Auth), monitoramento e botão "pausar envio". Um pico legítimo (ex.: 200 cotações publicadas no mesmo dia) atrasará e-mails em horas — aceitável no MVP; acima disso, migrar para Resend (T19/16.5). **Pendente:** confirmar com o Simply SMTP autenticado a partir de Vercel/Supabase e limite efetivo da conta (checklist pré-lançamento).
- **SPF `-all`:** qualquer envio `From: @oboya-horticulture.com` por outro provedor (Resend, SES…) sem antes adicionar o `include:` e DKIM desse provedor será rejeitado/quarentenado pelo DMARC. Nunca ativar `EMAIL_PROVIDER=resend` em produção antes do DNS (16.5).
- **Supabase Auth e-mails não passam pela fila:** o limite é controlado só pelo rate limit do Supabase (≤ 100/h) e pela caixa dedicada `login@`; um ataque de OTP flood é mitigado por Turnstile + rate limit do Supabase; mesmo assim, se `login@` for suspensa, o login para de funcionar → monitorar falhas de OTP (Supabase logs) e ter plano de troca de caixa/provedor.
- **`nodemailer` (nova dependência):** justificada em 2.5; manter fixada em versão minor; só server. Alternativa sem dependência seria o adaptador Resend, inviável agora pelo SPF.
- **Policy `"Users insert own profile"`:** confirmar por grep antes do drop.
- **Triggers de identidade sem bypass de service role:** seeds que criam staff para uid de cliente falham por desenho; documentar.
- **Casdoor:** checagem de identidade antes de `cms_casdoor_find_user_id_by_email`; unit test com mock.
- **Transferência internacional:** go-live do gate espera o texto final do aviso de privacidade; bump de `PRIVACY_NOTICE_VERSION` força re-aceite também em formulários existentes — coordenar.
- **Caixa `info@oboya-horticulture.com` como canal do encarregado:** definir quem monitora e prazo de resposta (LGPD: 15 dias) — operacional.
- **Registro de países:** cobertura inicial limitada; fallback para o resto; teste garante resolução para todo país do catálogo.
- **Pessoa física/CPF:** mascarar sempre; sem busca por CPF completo.
- **Feature flags de auth:** código inativo até ativação; testes nos dois estados.
- **Cookies de sessão (risco aceito):** `cookieOptions` = `Secure` (hosted/https) + `SameSite=Lax` em server/middleware/browser client. **HttpOnly não é possível** enquanto o `verifyOtp` rodar no browser client (precisa ler/gravar o cookie); mitigação: CSP, sem HTML de terceiros no `/account`, revogação de outras sessões após troca de e-mail/senha, reauth (≤15 min) para trocar senha e excluir conta.
- **Escritas sensíveis via service role:** `tax_id`, `tax_id_type`, `registration`, `completed_at` (empresa) e INSERT em `customer_order_messages` não têm grant para `authenticated`; as APIs validam (papel, país, checksum, teto de 20 mensagens/h contado no banco) e gravam com service role. Conflito de documento retorna erro genérico e fica em `customer_audit_log` (`company.tax_id_conflict`) para o staff.
- **Fila de e-mail:** tetos por hora contados na própria tabela (5 por template, 3 convites, 12 total por destinatário; caixa do staff isenta) + convites só de empresa completa (RPC) com teto de 20/h por empresa; `params.path` do convite é apagado após o envio.
- **Prod fail-closed:** Turnstile sem secret falha em runtime hospedado; `CRM_ORDERS_SECRET` obrigatório em produção (sem fallback a `INBOUND_LEADS_SECRET`).
- **Proxy em `/{locale}/account|checkout`:** custo extra de `getUser()`; manter fora do resto do site.
- **`updateSession` redirect loop:** teste e2e.
- **Mesmo namespace `account.json`** (T3, 3b, 5a–5c) e `admin.json` (9a–9d) → sequenciais; shop × admin em paralelo.
- **Dashboard Supabase (não código):** SMTP customizado `login@`, templates, expiração OTP, CAPTCHA do Supabase **OFF**, "secure email change", rate limit de e-mail; registrar em `memory/prod-pending-sql.md`.
- **`/shop/checkout/page.tsx` e `/checkout/page.tsx` coexistem:** T4 verifica; não duplicar gate.

---

## 15. Perguntas abertas — status
| # | Pergunta | Status | Decisão |
|---|---|---|---|
| 1 | OTP vs senha | **decidido** | OTP-only ligado no MVP; senha + Google/Microsoft construídos atrás de flags (off) (T3b) + seção 16 |
| 2 | Documento fiscal obrigatório? | **decidido** | Opcional no cadastro; **obrigatório antes do primeiro RFQ** (por país) |
| 3 | Contas híbridas | **decidido** | **Bloquear nos dois sentidos** |
| 4 | Provedor de e-mail | **decidido** | **Simply SMTP no MVP** (`smtp.simply.com:587` STARTTLS, usuário = e-mail completo, senha só em env; **não** usar `websmtp.simply.com`), `noreply@` para a app e `login@` para o Supabase Auth; adaptador `nodemailer` (justificado) com **fila/throttle** por causa dos limites do Simply (300/2 h, auto-suspensão, sem marketing); Resend REST pronto como alternativa (`EMAIL_PROVIDER`), ativável só após DNS (16.5). SPF/DKIM/DMARC **verificados**. Pendente operacional: confirmar limites/SMTP autenticado externo com o Simply |
| 5 | Aprovação manual de empresas | **decidido** | Não |
| 6 | Submissões antigas | **decidido** | **Histórico** somente leitura; não viram pedidos |
| 7 | B2C / operação global | **decidido** | B2B-first com pessoa física; país primeiro; registro TS por país; perfil leve + "Complete seu cadastro" |
| 8 | Rótulo do staff | **decidido** | Nome do vendedor (sem e-mail) |
| 9 | Validade/lembrete + admin | **decidido** | Configuráveis (`shopConfig.rfq`, 15 d / T-3); módulo Customers completo |
| 10 | Toggle do gate | **decidido** | `shopConfig.rfq.requireAccount` default on |
| 11 | Região/DPA Supabase, encarregado | **decidido** | `us-west-2` (EUA); DPA público da Supabase (SCCs); aviso divulga transferência internacional (LGPD art. 33 / GDPR cap. V); encarregado `info@oboya-horticulture.com`; Simply.com (UE) listado como operador de e-mail |
| 12 | Webhook de status do CRM | **pendente** | MVP: staff atualiza no admin; webhook v2 (T13) |

---

## 16. Próximos passos — ativar senha, OAuth e (se necessário) Resend
Pré-condição: T3b/T6 entregues, testes verdes nos dois estados.

### 16.1 Senha (login principal; flag ligada por padrão)
Código: `LoginFlow` (login, criar conta, esqueci a senha, criar senha), `/account/profile/security`, `POST /api/account/auth/password/{sign-in,change}` (404 com flag off), `src/lib/account/{password.server,password-rules,password-api.server,bootstrap.server}.ts`. Regra: ≥ 9 caracteres, ≤ 128, sem composição, HIBP k-anonymity (só 5 chars do SHA-1 saem; falha de rede = fail-open, Supabase "leaked password" é a 2ª camada). Aceitar OTP de 6–8 dígitos.
1. Supabase → Authentication → Providers → Email: **"Confirm email" ON**, "Secure email change" on, **"Secure password change" on** (exige login recente; o OTP recém-verificado satisfaz), **Minimum password length 9**, "Prevent use of leaked passwords" on (Pro). Template "Magic Link" com `{{ .Token }}`; OTP length 6 ou 8 (a UI aceita 6–8).
2. Vercel env: nenhuma obrigatória (padrão ligado); `ACCOUNT_AUTH_PASSWORD_ENABLED=false` só como chave de emergência; redeploy.
3. Testes: `npm test -- password`; smoke em Preview (criar conta por OTP + senha, logout, login por senha, esqueci a senha, login por código de conta antiga cai no passo criar senha).
4. Rollback: `ACCOUNT_AUTH_PASSWORD_ENABLED=false` (UI só com código; rotas de senha 404; contas com senha continuam entrando por OTP).

### 16.2 Google OAuth (T3b: construído, flag off)
Código: botão em `LoginFlow` (`OAuthButtons`), `signInWithOAuth({provider:"google"})` com `redirectTo` = origem própria + `/auth/account/callback?next=<safeAccountNext>`; o callback roda o **mesmo bootstrap** do OTP (guarda de identidade, `account_type=customer`, consentimento, vínculo de histórico), recusa provider com flag off e e-mail sem `email_verified`. País inicial = padrão do idioma (editável em `/api/account/profile/country`).
1. Google Cloud Console → OAuth client (Web): origin `https://<dominio>`, redirect `https://<project-ref>.supabase.co/auth/v1/callback`; consent screen (external, `email profile openid`).
2. Supabase → Providers → Google: Client ID/Secret ("Skip nonce check" off).
3. Supabase → URL Configuration → Redirect URLs: `https://<dominio>/auth/account/callback`, previews, localhost.
4. Vercel env `ACCOUNT_AUTH_GOOGLE_ENABLED=true`; redeploy.
5. Testes: `npm test -- callback`; smoke com conta Google nova e existente; não ligar linking manual para e-mails não verificados.
6. Identidade: e-mail staff → callback `error=staff_account` → `account.staffAccount`.
7. Privacidade: adicionar Google como terceiro no aviso (`src/content/privacy-policy*.ts`) e bump de `PRIVACY_NOTICE_VERSION` se o texto mudar.
8. Rollback: flag `false` (botão some; sessões Google novas são encerradas no callback).

### 16.3 Microsoft (Entra ID, T3b: construído, flag off)
1. App registration "Oboya Shop", multi-tenant + contas pessoais, redirect `https://<project-ref>.supabase.co/auth/v1/callback`, client secret (rotação), permissões `openid email profile User.Read`; em "Token configuration" adicionar claim opcional `email` e `xms_edov` (e-mail verificado) — o callback exige o claim **`xms_edov`** (lido de `identities[azure].identity_data`; `email_verified` NÃO é confiável no Entra, o claim `email` é editável em muitos tenants); se o tenant não o enviar, o login OAuth é recusado e o cliente usa OTP.
2. Supabase → Providers → Azure: ID/Secret, tenant URL `https://login.microsoftonline.com/common`.
3. Redirect URLs idem; env `ACCOUNT_AUTH_MICROSOFT_ENABLED=true`; redeploy.
4. Testes e rollback idem 16.2; privacidade: adicionar Microsoft no aviso.

### 16.4 Checklist pós-ativação (auth)
- [ ] lint + i18n:check + test + build + test:e2e; smoke em Preview; monitorar 48 h; atualizar aviso de privacidade e `memory/prod-pending-sql.md`; revisar `safeAccountNext`/Redirect URLs.

### 16.5 Migrar e-mails para Resend (quando volume > ~150/h ou após suspensão)
1. Resend → Domains → adicionar `oboya-horticulture.com` (ou subdomínio `mail.oboya-horticulture.com` — recomendado, isola reputação e não mexe no SPF raiz).
2. **DNS antes de qualquer envio:** se domínio raiz: SPF passa a `v=spf1 include:spf.simply.com include:amazonses.com -all` (ou o include indicado pela Resend) e adicionar os CNAMEs DKIM `resend._domainkey`; se subdomínio: SPF/DKIM próprios do subdomínio e `EMAIL_FROM=noreply@mail.oboya-horticulture.com`. Aguardar verificação "Verified" na Resend.
3. Vercel env: `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM` conforme item 2; `EMAIL_HOURLY_BUDGET` pode subir (ex.: 1000). Redeploy. A fila continua (a Resend também tem limites por segundo).
4. Webhook de bounce/complaint (T19) → marca `failed` e bloqueia reenvio ao destinatário.
5. Testes: unit do adaptador; 1 envio real em Preview com DKIM/DMARC `pass`; monitorar 48 h.
6. Supabase Auth pode continuar no Simply (`login@`) ou migrar para o SMTP relay da Resend — decisão independente.
7. Privacidade: adicionar Resend (EUA) como operador no aviso.
