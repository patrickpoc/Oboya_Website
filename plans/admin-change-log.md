# Log de alterações do site (aba "Logs")

- status: in-progress
- requested: 2026-12-03 · by: Patrick

## Goal
Registrar toda edição de conteúdo do SITE feita no admin (o quê, onde, quem, quando) e exibir em "Logs", visível apenas para Super Admin. Escopo (decisão do usuário): conteúdo do site. Fora de escopo: marketplace/produtos/shop, formulários/leads, candidaturas (careers applications), usuários/access control (pulado: não é conteúdo do site).

## Inventário de escritas (src/app/api)
Auditado = gera 1 entrada via `auditChange` (src/lib/cms/server/audit-logs.server.ts).

| Rota | Métodos | Escopo | Auditado |
|------|---------|--------|----------|
| about, blog-page, careers-page, case-studies-page, contact-page, contact-team, homepage, innovation-page, legal-pages/[kind], news-page, oboya-terra, site-footer, site-header, solutions | PUT | site | sim (`gateSettingsDocument` -> `submitOrApply`) |
| blog-posts | POST (upsert), DELETE | site | sim (`submitOrApply`); reorder: não |
| case-studies | POST, DELETE | site | sim (`submitOrApply`) |
| faqs | PUT, DELETE | site | sim (`submitOrApply`) |
| careers/openings | POST, DELETE | site (vagas públicas) | sim (`submitOrApply`) |
| blog-authors, blog-categories | POST, DELETE | site | sim (explícito) |
| map-locations | PUT | site | sim (explícito) |
| media | POST (upload/complete, pasta, tags, mover), DELETE | site | sim (explícito) |
| change-requests/[id], approvals | aprovar/rejeitar/cancelar | site | sim (`audit()` em approvals.server, agora com entidade/label/diff) |
| approvals/policies, marketplace/global-market, marketplace/filters/remove, forms/export, careers/applications/export, careers/applications/[id] | PUT/POST | admin | já tinham entrada legada (mantidas; fora da visão padrão) |
| products*, marketplace/{currencies,filters,shop-config,checkout} | write | marketplace | não (fora de escopo) |
| forms*, careers/applications* (activities, cv) | write | leads/candidatos | não (fora de escopo) |
| users*, access-control*, me* | write | admin | não (fora de escopo, mencionar) |
| media/import-url | POST | import de produtos | não (uso do marketplace) |
| blog-posts/preview-link | POST | link de preview | não (não altera conteúdo) |
| audit-logs | POST | manual | super admin; autoria = chamador |

## Tasks
| # | Task | Agent | Files | parallel |
|---|------|-------|-------|----------|
| 1 | Migration (colunas + RLS super_admin) | builder-admin | supabase/migrations/20261203_cms_audit_logs_details.sql | no |
| 2 | Helper de diff/redação + `auditChange` + `queryAuditLogs` | builder-admin | src/lib/cms/audit/changes.ts, src/lib/cms/server/audit-logs.server.ts, src/lib/cms/types | no |
| 3 | Ligar em submitOrApply/approvals, authors, categories, map, media | builder-admin | approvals.server.ts, rotas | no |
| 4 | API super admin + página Logs + nav | builder-admin | api/cms/audit-logs, audit-logs/page.tsx, navigation.ts, admin-path-module.ts | no |

## i18n
`admin.nav.auditLogs` ("Logs"), `admin.audit.*` (when/who/where/what, filtros, modules.*, actions.*).

## Acceptance criteria
- [x] Cada escrita de site gera 1 entrada (best effort, nunca quebra a operação)
- [x] Sem corpo rich-text, sem segredos; tamanho limitado (40 itens, strings 80 chars)
- [x] Logs só super_admin: nav, layout (rota), API 403, RLS
- [ ] Aplicar migration; i18n agent mirror; security-reviewer
- [x] lint + tsc + test (build não rodado a pedido)

## Risks / notes
- Migration precisa ser aplicada antes do deploy (insert/select usam novas colunas).
- Policy de insert agora exige user_id = auth.uid() no fallback sem service role.
