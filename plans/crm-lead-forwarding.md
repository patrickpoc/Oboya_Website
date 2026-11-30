# Encaminhamento de leads para o Oboya_CRM (Fase 2, Contrato A)

- status: em implementação (tarefas #1, #2, #3, #5, #6, #7 feitas por builder-admin; #4 com builder-shop)
- requested: 2026-11-30 · by: Patrick (orquestrador)

## Objetivo
Cada lead público gravado em `cms_form_submissions` (contato via `POST /api/cms/forms` e cotação/RFQ via `POST /api/shop/rfq`) é enviado ao Oboya_CRM (`POST {CRM}/api/inbound/leads`) segundo o **Contrato A**, que é fixo. O envio é assinado com HMAC e tem idempotência. O estado do envio fica gravado na própria linha (`crm_sync_*`). Falhas transitórias voltam a ser tentadas por um cron. Um script de backfill envia leads antigos. O visitante nunca vê a resposta do CRM, e uma falha de envio nunca quebra o formulário. Sem `CRM_INBOUND_URL` + `INBOUND_LEADS_SECRET` o site funciona exatamente como hoje. Fora de escopo: UI no admin, retenção e `purge-forms`.

## Fatos levantados no código (base do plano)
- **Mesma tabela para os dois tipos.** `addQuoteSubmissionWithReference` (`src/lib/cms/server/forms.server.ts:343`) chama `addFormSubmissionDurable({ type: "quote", status: "new", data: { ...data, referenceId } })`. Logo, RFQ e contato ficam em `public.cms_form_submissions`, com `type` = `contact` | `quote`. A tabela também aceita `newsletter` | `career` (`src/lib/cms/types/index.ts:131`), e esses tipos **não** são encaminhados. `referenceId` tem índice único (`20260914_cms_form_rfq_reference.sql`). A função devolve `{ entry, referenceId }`, e `entry` já traz `id`, `data` e `createdAt`.
- `addFormSubmissionDurable` insere só `type, status, data`. As colunas novas dependem do `default` do banco, e por isso **não é preciso mexer em `forms.server.ts`** (arquivo grande, fora do caminho crítico).
- Formato gravado de **contato** (`src/app/api/cms/forms/route.ts:251-269`): `firstName, lastName, email, phone ("" se vazio), countryCode (ISO-2 de WORLD_COUNTRIES ou "OTHER"), countryName (|| countryCode), company? (só se preenchido), subject, message, marketingOptIn, privacyNoticeVersion, acceptedAt, meta: { ipHash, page?, locale?, referrer?, utm? }`. **Não há** campo `privacyAccepted` nem `locale` no nível de cima.
- Formato gravado de **cotação** (`src/app/api/shop/rfq/route.ts:283-303`): `company, contactName, email, phone, country (|| market.name), countryCode (código do catálogo de mercados), message ("" possível), currency, officeId (null possível), items[], itemCount, total (null se quote_only), pricing ("estimated"|"mixed"|"quote_only"), pendingItemCount, marketingOptIn, privacyNoticeVersion, acceptedAt, meta, referenceId`. Cada item tem `productId, variantId|null, variantName|null, variantColor|null, image, sku, name, quantity, saleMode, unitPrice|null, lineTotal|null`. **Não há `unit`.**
- Linhas anonimizadas ficam com `data = { redacted: true }` (`anonymizeFormSubmissionDurable`).
- `after` (`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/after.md`) roda depois da resposta, dentro do `maxDuration` da rota (seção "Duration"). Roda mesmo se a resposta falhar (seção "Good to know"). Pode ficar dentro de funções utilitárias ("can be nested… utility functions that wrap `after`"). No Vercel usa `waitUntil` (seção "after-serverless"). Importa-se de `next/server`.
- Cron de referência: `src/app/api/cron/purge-forms/route.ts` (`Authorization: Bearer ${CRON_SECRET}`, 401 caso contrário). Os crons do `vercel.json` hoje são todos diários.
- Scripts: todos em `.mjs` puro, sem `tsx` em `devDependencies`. Leem `.env.local`/`.env` com um `loadEnvFile` próprio e usam `@supabase/supabase-js` com service role (ex.: `scripts/seed-products.mjs`). O `tsconfig` tem `allowJs: true` e `moduleResolution: bundler`. O Vitest só coleta `src/**/__tests__/**/*.test.ts`.

## Decisões de desenho
1. **Config / desligado.** `isCrmForwardingConfigured()` exige `CRM_INBOUND_URL` + `INBOUND_LEADS_SECRET` **e** Supabase com service role. No modo JSON local (sem Supabase) a integração fica sempre desligada, porque não há colunas de sync. `CRM_INBOUND_URL` é a **URL completa** do endpoint (`https://crm…/api/inbound/leads`). Em produção só se aceita `https:`. `http:` só vale para `localhost`.
2. **Status no envio quando desligado: `skipped`** (recomendado, em vez de deixar `pending`). A coluna nasce com default `pending`. Se a integração está desligada no momento do envio, o callback de `after()` marca a linha como `skipped` com `crm_last_error = 'not_configured'`. **Implicação para o backfill:** o cron reenvia só `pending`. Leads recebidos enquanto a integração estava desligada **não** são enviados sozinhos quando as variáveis forem configuradas, e precisam de `scripts/backfill-crm.mjs --status skipped`. Deixar `pending` faria o primeiro cron depois da configuração despejar todo o histórico acumulado sem controle (lote, dry-run, janela de datas). Isso seria um backfill implícito, e por isso foi descartado.
3. **Linhas já existentes** recebem `skipped` na migração (`add column … default 'skipped'` e depois `set default 'pending'`). Assim o deploy não dispara envio em massa, e quem decide é o backfill.
4. **Módulo puro compartilhado + wrapper server-only** (resolve o reuso pelo `.mjs`, sem nova dependência):
   - `src/lib/crm/contract.mjs`: ESM puro, só `node:crypto`, sem aliases `@/` e sem ler `process.env`. Exporta `MAX_BODY_BYTES = 65536`, `buildLeadPayload(submission) → { ok: true, payload } | { ok: false, status: "skipped"|"failed", reason }`, `serializeLeadPayload(payload) → string` (ordem de chaves fixa, logo o mesmo corpo em toda tentativa), `signLeadBody(secret, rawBody, unixSeconds) → "t=<unix>,v1=<hex>"` e `classifyCrmResponse(status | "network" | "timeout") → "sent" | "retry" | "failed"`.
   - `src/lib/crm/contract.d.mts`: tipos para o TS (`allowJs` já está ligado. Se o lint ou o build reclamarem, a alternativa é JSDoc + `// @ts-check`).
   - `src/lib/crm/forward.server.ts` (`import "server-only"`): lê o env, faz `fetch` (timeout de 8 s via `AbortSignal.timeout`, `redirect: "manual"`, headers `Content-Type: application/json`, `X-Oboya-Signature`, `Idempotency-Key: <submission.id>`) e grava o resultado via `createServiceClient()`. Exporta `scheduleCrmForward(submission)`, que envolve `after()` em try/catch e nunca lança. Exporta também `forwardSubmission(submission)` e `syncPendingCrmBatch({ limit, maxAttempts })`.
   - `scripts/backfill-crm.mjs` importa `../src/lib/crm/contract.mjs` por caminho relativo e replica só a parte de I/O (fetch + update), na mesma ordem e com as mesmas regras de classificação.
5. **Classificação.** 2xx (201 criado, 200 dedupe/replay): `sent`, `crm_synced_at = now()`, `crm_last_error = null`. 5xx, erro de rede ou timeout: continua `pending`, `crm_sync_attempts + 1`, `crm_last_error = "http_503"|"network"|"timeout"`. 4xx (400, 401, 413 e qualquer outro 4xx, incluindo 429): `failed`, sem retry. 3xx: `failed` (`redirect_<code>`). Ao chegar em `CRM_SYNC_MAX_ATTEMPTS = 8` com erro retryable: `failed` (`max_attempts:<último erro>`). O corpo da resposta do CRM **nunca** é gravado nem logado (só o código), para não vazar PII. `crm_last_error` é cortado em 200 caracteres.
6. **Validação local antes de enviar** (dentro de `buildLeadPayload`):
   - `data.redacted`, ou `type` ∉ {contact, quote}: `skipped`.
   - Sem prova de consentimento (`privacyNoticeVersion` ou `acceptedAt` ausentes): `skipped` (`no_privacy_evidence`). Não se envia `privacyAccepted: true` sem prova.
   - Campos obrigatórios ausentes, `items` fora de 1..50, item sem `sku`/`quantity`, ou corpo serializado > 64 KB: `failed` (`local_validation:<campo>` / `payload_too_large`), **sem** chamar o CRM.
7. **Corrida após o envio × cron.** O cron só pega `pending` com `created_at < now() - interval '5 minutes'`, em ordem crescente, `limit 25`, com concorrência 5. Um envio duplicado eventual é absorvido pelo `Idempotency-Key` (200 replay).
8. **Retry com o mesmo corpo.** O payload é reconstruído de forma determinística a partir de `data` + `createdAt` (o admin não edita `data`, só status/tags/assignee). O corpo é idêntico, a chave é a mesma e só a assinatura muda (novo `t`).

## Mapeamento de campos (Contrato A ← linha armazenada)
Comuns: `type ← row.type` · `email ← data.email` · `privacyAccepted ← true` (somente se houver `privacyNoticeVersion` + `acceptedAt`) · `marketingOptIn ← data.marketingOptIn === true` · `locale ← data.meta.locale` normalizado (ver D2) · `submittedAt ← row.createdAt` normalizado para `YYYY-MM-DDTHH:mm:ss.sss+00:00`.
Nunca enviar: `meta` (`ipHash`, `page`, `referrer`, `utm`), `privacyNoticeVersion`, `acceptedAt`, `itemCount`, `pendingItemCount`, `items[].image` e `items[].variantColor`.

| Contrato A (contact) | Origem |
|---|---|
| firstName / lastName / subject / message | `data.*` |
| phone | `data.phone` (pode ser `""`, ver D4) |
| countryCode | `data.countryCode` (pode ser `"OTHER"`, ver D3) |
| countryName | `data.countryName` (já é `|| countryCode` na gravação, ver D3) |
| company | `data.company` (ausente se vazio, ver D4) |

| Contrato A (quote) | Origem |
|---|---|
| referenceId, company, contactName, phone, country, countryCode, currency, pricing | `data.*` |
| message | `data.message` (pode ser `""`) |
| officeId | `data.officeId` (pode ser `null`) |
| total | `data.total` (`null` quando `pricing = quote_only`, ver D6) |
| items[].sku / quantity / name / productId / saleMode | `data.items[].*` (`name` já vem com a variante: `"Nome (Variante)"`) |
| items[].variantId / variantName / unitPrice / lineTotal | `data.items[].*`, omitidos quando `null` |
| items[].unit | **sem origem**, nunca enviado (D5) |

## Tarefas
| # | Tarefa | Agente | Arquivos | parallel |
|---|--------|--------|----------|----------|
| 1 | Migração: `crm_sync_status text not null` (add com default `'skipped'` para as linhas existentes e depois `set default 'pending'`), `crm_sync_attempts integer not null default 0`, `crm_synced_at timestamptz`, `crm_last_error text`. `check (crm_sync_status in ('pending','sent','failed','skipped'))` (idempotente via bloco `do $$`). Índice parcial `cms_form_submissions_crm_pending_idx on (created_at) where crm_sync_status = 'pending'`. **Sem** policies novas, RLS continua ligado e sem mexer em grants. | builder-admin | `supabase/migrations/20261130_cms_form_crm_sync.sql` (novo) | yes |
| 2 | Módulo `src/lib/crm` (dono: **builder-admin**, diretório novo e declarado aqui como dono único): `contract.mjs` + `contract.d.mts` (puros) e `forward.server.ts` (config, fetch assinado, gravação de status, `scheduleCrmForward`, `forwardSubmission`, `syncPendingCrmBatch`). Falha ao gravar status por coluna ausente (42703/PGRST204) só gera `console.warn`. Testes Vitest: `src/lib/crm/__tests__/contract.test.ts` e `forward.test.ts` | builder-admin | `src/lib/crm/contract.mjs`, `src/lib/crm/contract.d.mts`, `src/lib/crm/forward.server.ts`, `src/lib/crm/__tests__/*.test.ts` (todos novos) | yes (com #1) |
| 3 | `POST /api/cms/forms`: depois de `addFormSubmissionDurable`, chamar `scheduleCrmForward(submission)` antes do `return`. Resposta inalterada (`{ ok, id }`). Teste da rota com `@/lib/crm/forward.server` mockado | builder-admin | `src/app/api/cms/forms/route.ts`, `src/app/api/cms/forms/__tests__/route.test.ts` (novo) | yes (após #2) |
| 4 | `POST /api/shop/rfq`: desestruturar `{ entry, referenceId }` e chamar `scheduleCrmForward(entry)`. Resposta inalterada. Adicionar `vi.mock("@/lib/crm/forward.server")` ao teste existente e afirmar a chamada com `entry.data.referenceId` | builder-shop | `src/app/api/shop/rfq/route.ts`, `src/app/api/shop/rfq/__tests__/route.test.ts` | yes (após #2) |
| 5 | `GET /api/cron/crm-sync`: Bearer `CRON_SECRET` igual a purge-forms (401 caso contrário). Se a integração estiver desligada: `200 { ok: true, disabled: true }` sem tocar no banco. Senão `syncPendingCrmBatch({ limit: 25, maxAttempts: 8 })` → `{ ok, processed, sent, retried, failed }` (sem PII). `export const maxDuration = 60`. Entrada no `vercel.json` (`*/15 * * * *`, ver R6). Teste da rota | builder-admin | `src/app/api/cron/crm-sync/route.ts`, `src/app/api/cron/crm-sync/__tests__/route.test.ts` (novos), `vercel.json` | yes (após #2) |
| 6 | `scripts/backfill-crm.mjs`: env via `loadEnvFile` (padrão de `seed-products.mjs`), service role. Flags `--send` (sem ela é dry-run), `--status skipped\|failed\|pending` (default `skipped`), `--since`/`--until` (ISO), `--type contact\|quote`, `--batch 25`, `--limit N`. Usa `contract.mjs`. Em dry-run imprime só contagens e, por linha, `id`, `type`, bytes e o resultado de `buildLeadPayload` (e-mail mascarado, sem corpo). Nunca imprime o segredo. Em modo real chama `buildLeadPayload` → `serialize` → `sign` → `fetch` → mesma classificação → `update`. Ignora `redacted` e tipos fora de contact/quote. Adicionar `"crm:backfill": "node scripts/backfill-crm.mjs"` | builder-admin | `scripts/backfill-crm.mjs` (novo), `package.json` | yes (após #2) |
| 7 | `.env.example`: acrescentar `CRM_INBOUND_URL=` e `INBOUND_LEADS_SECRET=` (sem `NEXT_PUBLIC_`), com comentário "server-only; vazio = integração desligada". Só acrescentar, sem copiar valores | builder-admin | `.env.example` | yes |

Ordem: #1, #2 e #7 em paralelo. Depois #3, #4, #5 e #6 em paralelo (nenhum arquivo em comum; #4 é o único do builder-shop). Nenhum arquivo da regra 7 do AGENTS.md é tocado. `forms.server.ts` **não** muda.

## i18n
Chaves novas ou alteradas em `messages/en/` (`namespace.path`): nenhuma. Não há UI nova e as respostas das APIs públicas não mudam.

## Critérios de aceite
- [ ] Sem `CRM_INBOUND_URL` ou `INBOUND_LEADS_SECRET`: o POST de contato e o de RFQ respondem igual a hoje (mesmo status e corpo), nenhum `fetch` sai para o CRM e a linha termina com `crm_sync_status = 'skipped'`, `crm_last_error = 'not_configured'`.
- [ ] Com a integração ligada e o CRM respondendo 201 ou 200: a linha fica `sent`, `crm_synced_at` preenchido, `crm_sync_attempts = 1`.
- [ ] CRM com 500/503, erro de rede ou timeout (>8 s): a linha continua `pending` e `crm_sync_attempts` sobe 1. A resposta ao visitante já foi enviada e não muda.
- [ ] CRM com 400/401/413 (e qualquer 4xx): a linha vira `failed`, `crm_last_error = "http_<code>"`, e o cron não a pega de novo.
- [ ] Mesmo que o envio ou a gravação do status lancem exceção, o POST público responde 200 com o corpo atual (teste com `scheduleCrmForward` lançando).
- [ ] Nenhum campo da resposta do CRM aparece na resposta ao visitante nem nos logs (só o código HTTP).
- [ ] Assinatura: para `secret = "s"`, `t = 1700000000` e um corpo fixo, `signLeadBody` devolve `t=1700000000,v1=` + hex calculado no teste com `createHmac("sha256", "s").update("1700000000." + body)`. O header bate com `/^t=\d+,v1=[0-9a-f]{64}$/`.
- [ ] Mapeamento: fixtures de contato e de cotação (formato real das rotas) geram payloads exatamente iguais aos esperados, e o JSON não tem `meta`, `ipHash`, `page`, `referrer`, `utm`, `privacyNoticeVersion`, `acceptedAt`, `image` nem `variantColor`. `privacyAccepted === true`, e `submittedAt` termina em `+00:00`.
- [ ] `redacted`, `newsletter`/`career` ou ausência de `privacyNoticeVersion`/`acceptedAt` levam a `skipped` sem fetch. Cotação com 0 ou 51 itens, item sem `sku` ou corpo > 65536 bytes leva a `failed` sem fetch.
- [ ] Retry: duas tentativas da mesma linha mandam corpo idêntico byte a byte e o mesmo `Idempotency-Key` (= `submission.id`), com `t` diferente.
- [ ] Ao chegar em 8 tentativas com 5xx, a linha vira `failed`.
- [ ] `GET /api/cron/crm-sync` sem Bearer, ou com Bearer errado, retorna 401. Desligado retorna `{ ok: true, disabled: true }`. Ligado processa no máximo 25 linhas `pending` com mais de 5 min.
- [ ] `vercel.json` contém `/api/cron/crm-sync`. As entradas `purge-forms`, `purge-careers` e `purge-product-history` continuam inalteradas.
- [ ] `node scripts/backfill-crm.mjs --dry-run --status skipped` não faz requisição HTTP nem `update`, e imprime só contagens, ids e o motivo de skip/fail.
- [ ] A migração roda duas vezes sem erro (idempotente). RLS de `cms_form_submissions` continua `enabled` e o número de policies não muda.
- [ ] `npm run lint && npm run i18n:check && npm test && npm run build` passam (e2e não é necessário, porque não há UI ou rota de página nova).

## Decisões do usuário (2026-11-30)
- D1-D7 aprovadas como propostas: `privacyAccepted=true` só quando há prova de aceite (`privacyNoticeVersion` + `acceptedAt`). Sem prova, a linha vira `failed` com `crm_last_error = "privacy_not_recorded"` e nada é enviado (isso substitui o `skipped`/`no_privacy_evidence` da decisão de desenho 6). `locale` vem de `meta.locale` (nunca se envia `meta`), normalizado para `en|pt-BR|es|zh-CN` com fallback `en`. `countryName` cai para o código. `phone`/`company` opcionais do contato são omitidos quando vazios. `items[].unit` não é enviado. `total`, `officeId` e `unitPrice` (e `lineTotal`) vão `null` quando nulos. `variantId`/`variantName` são omitidos quando nulos. `countryCode` da cotação segue como gravado.
- D8 (substitui a D10): HTTP 429 é transitório, igual a 5xx: continua `pending` com `crm_sync_attempts + 1` (e `failed` ao atingir 8 tentativas). Não vai para `failed` direto. `classifyCrmResponse(429) = "retry"`.
- Vercel é Pro: cron `/api/cron/crm-sync` a cada 15 minutos (`*/15 * * * *`). R6 resolvido.

- Revisão: nunca regredir `sent` (`.neq("crm_sync_status","sent")` em todo patch não-`sent`); `INBOUND_LEADS_SECRET` < 32 caracteres = não configurado; URL validada por `validateCrmUrl`. Backfill: **dry-run por padrão**, envio real só com `--send` (ex.: `npm run crm:backfill -- --send --status skipped --since 2026-11-01`); paginação por `(created_at, id)`; `--status failed` zera `crm_sync_attempts` antes de reenviar. Cron compara o Bearer em tempo constante.
- Risco aberto: se uma linha for anonimizada/redigida depois de `sent`, a redação não é propagada ao CRM.

## Divergências (código atual × Contrato A fixo — não adaptadas, precisam de decisão no CRM ou no produto)
- **D1 `privacyAccepted`.** Não é gravado. As rotas rejeitam o envio sem o aceite e guardam só `privacyNoticeVersion` + `acceptedAt`. O plano deriva `true` dessa prova. Linhas antigas sem ela ficam `skipped`. Confirmar se o CRM aceita isso como evidência.
- **D2 `locale`.** Não existe no nível de cima. Só há `data.meta.locale`, que vem do cliente (`document.documentElement.lang`), é opcional e é cortado pela regex `^[a-zA-Z-]{2,10}$`. Pode faltar ou não ser um dos 4 locales. Pergunta: o CRM exige `locale`? Proposta: normalizar para `en|pt-BR|es|zh-CN` e usar `en` como fallback (ou omitir se o contrato permitir).
- **D3 contato `countryCode`/`countryName`.** `countryCode` pode ser `"OTHER"` (não é ISO-2). `countryName` é texto livre do cliente com fallback para o próprio código, então pode chegar `"OTHER"` ou `"BR"`. Confirmar o que o CRM valida.
- **D4 contato `phone` e `company`.** `phone` é opcional (gravado como `""`) e `company` some quando vazio. Se o Contrato A exigir os dois, contatos sem eles retornam 400 e ficam `failed`. Definir entre omitir, mandar `""` ou mandar `null`.
- **D5 `items[].unit`.** Não existe no item gravado (nem no produto validado na rota). Nunca será enviado. `items[].name` já inclui o nome da variante.
- **D6 nulos na cotação.** `total = null` (pricing `quote_only`), `officeId = null`, `message = ""`, e `unitPrice`/`lineTotal = null` em linhas sob cotação. Proposta: omitir nos itens. Para `total`, `officeId` e `message` no nível de cima é preciso definir se vão `null` ou ausentes.
- **D7 `submittedAt`.** O Supabase devolve `+00:00` e o modo local devolve `Z`. O plano normaliza para `+00:00`. Hoje não existe fuso do visitante.
- **D8 cotação `countryCode`.** É o código do catálogo de mercados (configurável no admin, ver commit "show a configurable country as Global"), não necessariamente ISO-2.
- **D9 Correlação.** O Contrato A não tem id de origem. Contato não tem `referenceId`, então o único vínculo é o `Idempotency-Key` (UUID da linha). Confirmar se o CRM guarda esse valor.
- **D10 429.** Não está no contrato. Pela regra "4xx → failed" não há retry. Se o CRM tiver rate limit, os leads se perdem até um backfill manual com `--status failed`.
- **D11 Retenção.** `purge-forms` apaga linhas mais antigas que `FORM_RETENTION_DAYS`, inclusive `pending`/`failed`. O backfill só alcança o que ainda existe. Por decisão, retenção e purge não mudam.
- **D12 Modo sem Supabase.** Não há colunas de sync no JSON local, então a integração fica desligada em dev sem Supabase.

## Riscos / notas
- **security-reviewer obrigatório.** O diff toca `supabase/migrations/`, `src/app/api/cms/**`, `src/app/api/shop/**`, `src/app/api/cron/**`, `.env.example`, um segredo HMAC e uma chamada de saída com PII.
- **R1 Segredos.** `INBOUND_LEADS_SECRET` é lido só em `forward.server.ts` (`server-only`) e no script. `contract.mjs` recebe o segredo por parâmetro, nunca lê env e usa `node:crypto` (não entra no bundle do cliente). Nenhum log imprime segredo, assinatura, corpo, e-mail ou resposta do CRM.
- **R2 RLS.** A migração só adiciona colunas, uma check e um índice, sem policy e sem grant. Toda escrita continua via service role. Conferir que o default `pending` não abre caminho para `anon`, que continua sem insert desde `20260914_cms_rls_hardening.sql`.
- **R3 PII saindo do site.** E-mail, telefone e mensagem vão ao CRM. Exigir `https:` em produção e `redirect: "manual"`, para a assinatura não seguir redirect.
- **R4 Duração do `after()`.** Timeout de 8 s, bem abaixo do `maxDuration` padrão das rotas (doc `after.md`, "Duration"). Não é preciso mexer no `maxDuration` de `/api/cms/forms` nem de `/api/shop/rfq`.
- **R5 Testes de rota.** `after()` fora do escopo de request lança erro. Por isso as rotas chamam só `scheduleCrmForward` (que tem try/catch próprio) e os testes de rota mockam `@/lib/crm/forward.server`. O `after` é testado indiretamente, com `next/server` mockado em `forward.test.ts`.
- **R6 Frequência do cron.** Todos os crons atuais são diários. `*/15` pode exigir plano Vercel Pro. Se o deploy recusar, usar `0 * * * *` ou diário (o retry só fica mais lento).
- **R7 Deploy.** A migração `20261130_cms_form_crm_sync.sql` e as variáveis `CRM_INBOUND_URL`, `INBOUND_LEADS_SECRET` (e `CRON_SECRET`, que já existe) entram na lista "prod pending SQL/env" do usuário. Aplicar a migração **antes** de ligar as variáveis. Sem a migração, a gravação de status só gera warn e não há retry.
- **R8 Envio duplicado.** O cron pode coincidir com um `after()` atrasado. A mitigação é a janela de 5 min mais o `Idempotency-Key`, e o CRM responde 200 replay.
- **R9 Sem dependência nova.** Nada de `tsx`. O reuso pelo script vem de `contract.mjs` puro.
