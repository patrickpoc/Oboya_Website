# Launch backlog — consolidated from site review (2026-12-21)

status: waves 1+2 done (reviews GO, checks green: 2080 tests, e2e 121) — NOT committed; awaiting owner merge approval · branch `feat/launch-hardening` · launch target 2026-12-31
source: `plans/site-review-2026-12.md` (rubric + packages WP1–WP6)

## Scores (0–10)

| Topic | Planner first pass | After WP reviews (baseline) | After wave 1 (target) | Final |
|---|---|---|---|---|
| A. User flows (shop/account/checkout) | 7.2 | 7.0 | 8.0 | 7.6 (wave 1) → 7.6 (wave 2) |
| B. Navigation & IA | 7.0 | 7.4 | 8.0 | 7.7 (wave 1) → 7.7 (wave 2) |
| C. Admin | 7.0 | 6.4 | 7.8 | 7.0 (wave 1) → 7.3 (wave 2) |
| D. Security | 7.4 | 7.2 | 8.3 | 7.9 (wave 1) → 7.8 (wave 2) |
| E. Usability / a11y / perf | 6.8 | 6.5 | 7.3 | 6.8 (wave 1) → 7.0 (wave 2) |
| F. Code structure / tests | 7.2 | 6.5 | 7.4 | 7.1 (wave 1) → 7.3 (wave 2) |
| **Overall** | **7.1** | **6.8** | **7.8** | **7.4** (wave 1) → **7.5** (wave 2) |

Criterion detail (baseline): A1 7 · A2 7 · A3 7 · A4 8 · A5 6 | B1 7 · B2 8 · B3 8 · B4 6 · B5 8 | C1 6 · C2 6 · C3 7 · C4 7 · C5 6 | D1 7.5 · D2 7.5 · D3 8 · D4 8 · D5 5 | E1 7 · E2 5 · E3 6 · E4 6.5 · E5 8 | F1 8 · F2 7 · F3 5.5 · F4 6 · F5 6

## Backlog (impact 1–5 · difficulty S/M/L)

### Wave 1 — build now (agents, days 1–3)
| id | sev | imp | diff | owner | item |
|---|---|---|---|---|---|
| WP2-1 | high | 4 | S | shop | Server MOQ must use variant MOQ (`validate-lines.server.ts:103`) |
| WP2-2 | high | 4 | M | shop | RFQ errors as stable codes + per-code copy |
| P2 | high | 4 | S | shop | Reconcile must not expire attempts MP still reports pending/in_process |
| P3 | high | 3 | M | shop | Reconcile pending refunds |
| WP5-1/WP6-03 | high | 3 | S | platform | Proxy matcher for dotted `/admin` paths; strip inbound `x-admin-pathname`; layout fails closed |
| WP5-2 | high | 3 | S | admin | Audit-log users/roles/access-control/casdoor changes |
| WP6-01 | high | 3 | M | platform | Full CSP in Report-Only |
| WP6-02 | high | 3 | S/M | platform | `npm audit fix`, shadcn → devDependencies, Next 16.4.x, xlsx upload caps |
| WP4-02 | med | 3 | S | platform | Password change requires current password when one exists |
| WP5-4 | med | 2 | S | admin | Bounded JSON + zod on bulk/users/settings; guard before parse; same-origin in cmsGuard writes |
| WP5-5 | med | 2 | S | admin | Hide Marketplace → Checkout placeholders / link Gateways |
| P4 | med | 3 | S | admin | `environment=live` only for super_admin |
| P5 | med | 3 | M | admin | Payments ops counters (dead outbox, invalid webhooks, staff-action orders) |
| WP2-3/5/9/11 | med/low | 2–3 | S | shop | Anon RFQ guards; country switch keeps cart (no window.confirm); no fake QT ref; PDP 404 not cached |
| P6/P7/P8/P9 | med | 2 | S | shop | Webhook invalid-stamp throttle; map amount_mismatch/invalid_order; disputed view; test-mode e2e |
| WP4-03/06/08/09 | med/low | 2 | S | platform | Portal gate in layout; DB rate limiter; callback no-store; error copy |
| WP6-04/07/08/10 | low/med | 1–2 | S | platform | Unsplash dev-only; unified constant-time cron auth; map-locations bounded JSON; delete force-all-super-admin.sql |
| WP1-03/04/05/06/11 | med/low | 2–3 | S | site | notFound noindex; e2e 404 + coverage; off-palette hex; small green text contrast; cookie banner 12px |
| WP5-6/7/8/9 | low | 1–2 | S | admin | Gate copy i18n; invalidate session cache on role change; audit filter modules; no raw 500 message |
| WP1-09 | low | 2 | S | i18n | Delete dead `blog.posts.*` keys |
| WP6-05/11, P11 | med | 2 | S | docs | Migration list, payments env + runbook in SECURITY.md, plan statuses |

### Wave 2 — days 4–6 (after wave 1 review)
| id | imp | diff | item |
|---|---|---|---|
| WP5-3 | 3 | M | Optimistic concurrency (baseUpdatedAt → 409) on settings documents |
| WP2-6 | 3 | M | Trim catalog bootstrap JSON (948 KB) |
| P1 | 4 | M | `supabase/diagnostics/payments-rpc-smoke.sql` run on prod with test creds |
| WP6-06 | 2 | M | CI: npm audit, axe, Lighthouse |
| WP4-10 / WP2-12 | 2 | M | Signed-in account e2e; shop filters/back-button e2e |
| WP1-02 | 4 | S | Solutions → shop category deep links (needs owner mapping) |
| WP4-07/11, WP2-4, WP2-10 | 1–2 | S | N+1 emails RPC; delete retry; exact form rate-limit counts; anon RFQ email |

### Owner-blocked (see "Dados pendentes")
WP1-01 legal texts · WP4-01 Supabase CAPTCHA · WP4-04/05 Supabase SMTP/templates · WP2-7/8 catalog data · payments live credentials, CNPJ, Ecovaso, fiscal, logistics.

## 10-day plan
| Day | Date | Work |
|---|---|---|
| 1 | 12-21 | Review done; wave 1 starts (4 builders in parallel) |
| 2–3 | 12-22/23 | Wave 1 finish → i18n → reviewer + security-reviewer → full checks → PR (owner approves merge) |
| 3 | 12-23 | Owner: Supabase CAPTCHA/SMTP, legal texts started, MP checklist on prod (test mode) |
| 4–6 | 12-24/26 | Wave 2; payments RPC smoke on prod; owner data applied in admin |
| 7 | 12-27 | Full regression on prod: Lighthouse/axe, mobile 390 px, 4 locales |
| 8 | 12-28 | **Freeze** (only blocker fixes) |
| 9 | 12-29 | Go/no-go: payments live or `PAYMENTS_ENABLED=false` / keep test gate |
| 10 | 12-30/31 | Launch; log monitoring 48 h |

### Go / no-go
- No open blocker/high from this backlog; lint, i18n, tests, build, e2e green.
- pt-BR Terms + refund policy published; Supabase CAPTCHA + custom SMTP verified.
- Payments: live only if live credentials + webhook + RPC smoke + legal/fiscal OK; otherwise keep test gate or disable.


## Remaining to reach ≥8 per topic (post wave 2)
- A: live MP sandbox evidence (A3); signed-in account e2e (needs a test auth strategy).
- B: owner fills Solutions→shop mapping; real 404 for streamed notFound everywhere.
- C: reconciliation view/alerts; breadcrumbs on nested admin routes.
- D: RLS smoke with anon/auth JWTs; CSP enforced after 1 clean week; admin MFA enforced; live webhook evidence.
- E: record Lighthouse/axe numbers; mobile audit at 390 px.
- F: DB/RLS integration tests; migration drift check in CI.

## Pending SQL for this branch
- `supabase/migrations/2026122101_company_member_emails.sql` (app falls back without it).
- Optional: `supabase/diagnostics/payments-rpc-smoke.sql` (begin…rollback; verifies payment RPCs).

## To-do do dono (2026-12-22)
- [ ] Revisar rascunho pt-BR dos Termos (`plans/legal/termos-de-uso-pt-BR-rascunho.md`) → depois publicar
- [ ] Trocar as 38 imagens Unsplash da página Sobre por imagens próprias (pós-lançamento)
- [ ] Pagamentos: credenciais de produção MP Recycling (token + segredo webhook)
- [ ] Ecovaso: conta MP, dados da empresa, lista de SKUs
- [ ] Definir emissão de NF-e, responsável por contestações e quem aprova reembolsos
- [ ] Logística: tabelas de frete/transportadoras, quem paga frete, NCM por SKU, exportação
- [ ] Renomear slugs de categoria `and` / `option`
- [ ] Liberar países (ou despublicar) os 11 produtos sem país

Lembretes (memória): env vars Vercel, e-mail do DPO, razão social/CNPJ/nome na fatura da Recycling.
Feito: rodapé sem "Admin login" (padrão). Texto de confirmação da cotação já sai traduzido (padrão em 4 idiomas).
- [ ] (lembrete) Ligar Soluções → Loja em Admin → Website → Soluções (proposta: Flores→Cultivo, Hortaliças→Propagação, Frutas→Colheita, Logística→Transporte, Máquinas→Automação)
