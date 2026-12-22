# Site review Dec/2026 — general structural review before launch (target 2026-12-31)

- status: draft
- requested: 2026-12-21 · by: Patrick (via orchestrator)
- scope: whole site (public, shop, account, admin, background jobs). Review only — no code in this plan.
- inputs read: `AGENTS.md`, `CLAUDE.md`, `plans/payments-gateways.md`, `plans/score-8-plus.md`, `plans/feedback-dec-2026.md`, `docs/SECURITY.md`, `docs/SETUP-STAGING.md`, `docs/CASDOOR.md`, `vercel.json`, `next.config.ts`, `src/proxy.ts`, `src/app/sitemap.ts`, `src/app/[locale]/layout.tsx`, admin layout/guards, payments routes/libs, account DAL, e2e specs, CI workflow, migrations list.

## Goal
Produce a single evidence-based map of every user flow, a 0–10 rubric, first-pass baseline scores, six non-overlapping review packages for parallel reviewers, a payments/logistics readiness list split into "owner data/bureaucracy" vs "buildable now", and a 10-day launch skeleton with go/no-go gates. Reviewers then produce findings (blocker/high/medium/low) that the orchestrator routes to the owning builder in two fix waves before freeze.

---

## 1. Flow inventory

Legend: **Entry** = route(s); **Key files** = where the flow is implemented; **Owner** = builder agent per `AGENTS.md`.

### 1.1 Public site (`builder-site`)
| Flow | Entry | Key files | Notes |
|---|---|---|---|
| Home | `/{locale}` | `src/app/[locale]/page.tsx`, `src/components/sections/**` (HeroMedia, BusinessSolutions, ecosystem), `src/components/layout/HomeIntroGate.tsx` | Hero video + intro gate; ecosystem arc covered by `e2e/smoke.spec.ts` |
| Solutions | `/{locale}/solutions`, `/{locale}/solutions/[category]` | `src/app/[locale]/solutions/**`, `src/components/solutions/**`, `src/lib/cms/server/solutions-page.server.ts` | SSR verified in feedback plan; one `<h1>` fix applied |
| About / Contact / FAQs / Terms / Privacy | `/{locale}/{about,contact,faqs,terms,privacy}` | `src/app/[locale]/[...slug]/page.tsx` (registry in `src/constants/pages.ts`, `dynamicParams=false`), `src/components/{about,contact,faqs,legal}/**` | Breadcrumb + FAQPage JSON-LD present; `siteAlternates` canonical/hreflang |
| Case studies | `/{locale}/case-studies`, `/[slug]` | `src/app/[locale]/case-studies/**`, `src/components/case-studies/**`, `src/lib/cms/repositories/case-studies-repository.ts` | Slug normalisation added (A15) |
| Blog / Newsroom | `/{locale}/blog`, `/blog/[slug]`, `/{locale}/news`, `/news/[slug]` | `src/app/[locale]/{blog,news}/**`, `src/components/{blog,news}/**`, `src/lib/cms/news-external.ts` | External news posts excluded from sitemap (`sitemap.ts:57`) |
| Innovation / Oboya Terra | `/{locale}/innovation-with-purpose`, `/{locale}/oboya-terra` | `src/app/[locale]/{innovation-with-purpose,oboya-terra}/page.tsx` | CMS-driven |
| Careers (work) | `/{locale}/work`, `/work/[slug]`, `/work/apply`, `/work/[slug]/apply`, `/thanks` | `src/app/[locale]/work/**`, `src/components/work-with-us/**`, `src/app/api/careers/apply/**`, `src/lib/cms/server/careers-public*.ts` | `/work-with-us` → 308 `/work` (`next.config.ts:53`) |
| Global presence / map | `/{locale}/map`, home map section | `src/app/[locale]/map/page.tsx`, `src/app/api/map-locations/route.ts`, `src/lib/map-locations.server.ts` | Public API, tested |
| Legacy redirects | `/products/*` → `/shop`, `/shop/cart` → `/shop?cart=open`, `/shop/checkout` → `/checkout` | `next.config.ts:37-64`, `src/lib/shop/listing-redirects.ts` (`?category=`, `?page=` → 308) | |
| 404 / errors | any unknown path | `src/app/not-found.tsx`, `src/app/[locale]/not-found.tsx` (static metadata, noindex), `src/app/[locale]/error.tsx`, `src/components/ui/not-found-page.tsx` | **Streamed `notFound()` inside Suspense returns HTTP 200 + noindex** (documented in `e2e/smoke.spec.ts:85`) — soft-404 for dynamic slugs (work, blog, case studies, PDP) |
| Locale switching | `NEXT_LOCALE` cookie, `/{locale}` prefix | `src/proxy.ts` (`createIntlMiddleware`, secure cookie), `src/i18n/routing.ts`, `src/components/layouts/Navbar.tsx` (language switcher) | 4 locales; `zh-CN` loads Noto Sans SC |
| SEO | `/sitemap.xml`, `/robots.txt`, per-page metadata | `src/app/sitemap.ts` (alternates on every entry), `public/robots.txt` (disallow `/admin`, `/api`), `src/lib/seo/{alternates,jsonld,describe}.ts`, `src/lib/shop/seo.ts`, `src/lib/shop/product-jsonld.ts`, `src/app/[locale]/layout.tsx` (metadataBase, OG default, icons) | `e2e/site-seo.spec.ts`, `e2e/shop-seo.spec.ts` |
| Consent / analytics | all pages | `src/components/privacy/{CookieConsentBanner,ConditionalAnalytics}.tsx`, `src/lib/privacy/cookie-consent.ts` | Analytics only after opt-in |

### 1.2 Shop / RFQ / payment checkout (`builder-shop`)
| Flow | Entry | Key files | Notes |
|---|---|---|---|
| Shop home / catalog | `/{locale}/shop`, `/shop/page/[n]` | `src/app/[locale]/shop/page.tsx`, `src/components/shop/ShopPageContent.tsx`, `src/components/shop/home/**`, `src/lib/shop/catalog-server.ts`, `src/app/api/shop/catalog/route.ts` (ISR + tag) | SSR first page + client hydration |
| Category listing | `/{locale}/shop/c/[category]/[[...sub]]`, `/page/[n]` | `src/app/[locale]/shop/c/**`, `src/lib/shop/category-routes.ts`, `src/components/shop/catalog/{ProductCatalog,FilterSidebar,FilterChips}.tsx` | |
| Filters / search / sort / market | query state | `src/lib/shop/{url-state,filters,filter-groups,market,global-market}.ts`, `src/components/shop/header/{ShopSearch,MarketSheet,CategoriesMenu}.tsx`, `toolbar/{CountrySelector,CurrencySelector,SortDropdown}.tsx` | Country/currency per market; "All countries" default |
| Product page (PDP) | `/{locale}/shop/products/[id]` (sku or id) | `src/app/[locale]/shop/products/[id]/page.tsx`, `src/components/shop/product/**`, `src/lib/shop/{sale-mode,price-display,indicative-price,product-logistics}.ts`, `src/app/api/shop/products/[id]/route.ts` | Sale modes: `stock`, `quote`, sample (`plans/shop-sale-modes.md`); JSON-LD Product/Offer |
| Compare / favorites / recently viewed | `/shop/compare`, `/shop/favorites` | `src/components/shop/{compare,favorites}/**`, `src/lib/shop/{compare,favorites,recently-viewed,local-list}.ts` | localStorage; noindex |
| Catalog export (download) | shop header | `src/app/api/shop/catalog/export/route.ts`, `src/lib/shop/catalog-export*.ts`, `src/components/shop/catalog/CatalogDownloadMenu.tsx` | Admin toggles per format |
| Quote list (cart) | sheet / `?cart=open` | `src/contexts/ShopContext.tsx`, `src/contexts/shop/**` (`useShopCommands.ts` shared file), `src/components/shop/cart/**` | |
| RFQ checkout | `/{locale}/checkout` | `src/components/checkout/{CheckoutPage,CheckoutStickyBar,RfqDetailsForm,CompletenessCard,QuickOrderPanel,CheckoutSuccessDialog}.tsx`, `src/app/api/shop/rfq/route.ts`, `src/lib/shop/checkout/{validate-lines.server,delivery,quote-pricing}.ts`, `src/lib/account/checkout.server.ts` | Account mode = session identity, no captcha; anonymous mode = Turnstile; CRM forward (`src/lib/crm/forward.server.ts`) |
| Payment checkout (Mercado Pago) | "Pay now" on `/checkout` | `src/app/api/shop/payments/{checkout,config}/route.ts`, `src/lib/shop/payments/{eligibility,routing,accounts.server,mercadopago.server,state-machine,apply-event.server}.ts`, `src/components/checkout/PaymentTestDialog.tsx` | Kill switch `PAYMENTS_ENABLED`; non-live account requires `confirmTest`; stock reserved at attempt (RPC `payment_create_attempt`, `2026121703_payments_rpcs.sql`) |
| Return page | `/{locale}/checkout/return/[attemptId]` | `src/app/[locale]/checkout/return/[attemptId]/page.tsx`, `src/components/checkout/CheckoutReturn.tsx`, `src/app/api/shop/payments/attempts/[id]/route.ts` | DB-only decision; query params ignored |
| Webhook | `POST /api/shop/payments/webhooks/mercadopago/[slug]` | `.../route.ts`, `src/lib/shop/payments/{mercadopago-signature,webhook-dedupe.server,mercadopago-map}.ts` | Signature → dedupe → re-fetch → monotonic apply |

### 1.3 Customer account (`builder-site` pages / `builder-shop` checkout glue; API under `src/app/api/account/**`)
| Flow | Entry | Key files | Notes |
|---|---|---|---|
| Login / signup (e-mail code, password) | `/{locale}/account/login`, `LoginDialog` from shop | `src/components/account/auth/{LoginFlow,LoginDialog,PasswordField,Turnstile,OAuthButtons}.tsx`, `src/app/api/account/auth/{send-code,password/sign-in,password/change,flags,logout}/route.ts`, `src/app/auth/account/callback/route.ts`, `src/lib/security/{auth-captcha.server,auth-rate-limit.server,turnstile.server}.ts` | Turnstile token forwarded to GoTrue; DB rate limit per IP + e-mail (`send-code/route.ts:29,35`) |
| Session | all `/account/**` | `src/lib/account/dal.server.ts` (`getUser()` only; staff vs customer split), `src/lib/supabase/customer-session.ts`, `src/proxy.ts:64` | `/api/account/me` answers 200 `{signedIn:false}` to anonymous (`me/route.ts:18`) |
| Profile / company completion | `/account/profile`, `/account/company`, `/company/addresses`, `/company/team`, `/invite/[token]` | `src/components/account/{profile,company}/**`, `src/app/api/account/{profile,company,addresses,team}/**`, `src/lib/account/countries/**` (completeness, validators) | Completeness gates RFQ and payment |
| Orders / quotes / messages | `/account/orders`, `/orders/[id]` | `src/components/account/orders/**`, `src/app/api/account/orders/**` (`transition`, `messages`, `documents`, `reorder`), `src/lib/account/{order-actions,messages,history}.server.ts` | `awaiting_payment`/`paid` + "Pay now" retry (`src/lib/account/__tests__/payment.test.ts`) |
| Privacy (LGPD) | `/account/privacy` | `src/components/account/privacy/**`, `src/app/api/account/privacy/{export,delete,info}`, `src/app/api/account/consents` | Re-consent banner on notice version bump |

### 1.4 Admin CMS (`builder-admin`)
| Flow | Entry | Key files | Notes |
|---|---|---|---|
| Login (password + Casdoor SSO), reset, change password | `/admin/login`, `/admin/{forgot,reset,change}-password` | `src/app/admin/(auth)/**`, `src/app/api/cms/auth/**`, `src/app/api/auth/casdoor/{login,callback,logout,backchannel-logout}`, `src/lib/auth/casdoor/**`, `src/lib/cms/server/casdoor.server.ts` | Casdoor identities need Super Admin approval (`docs/CASDOOR.md`) |
| Gate / RBAC | all `/admin/**` | `src/app/admin/(dashboard)/layout.tsx` (reads `x-admin-pathname` set in `src/proxy.ts:28`), `src/lib/cms/admin-path-module.ts`, `src/lib/cms/server/require-cms-auth.ts` (45 s per-isolate session cache, optional `CMS_REQUIRE_MFA`), `src/lib/cms/permissions/**` | Modules in `access-types.ts:27-43` incl. `payments` |
| Dashboard / approvals | `/admin/dashboard`, `/admin/approvals/{review,mine}` | `src/app/api/cms/{dashboard,change-requests,approvals}/**`, `src/lib/cms/server/{approvals,approval-policies,bulk-approval}.server.ts` | Change-request workflow |
| Website editors | `/admin/website/{home,about,solutions,oboya-terra,innovation,contact-team,contact-page,faqs,terms,privacy,header,footer,seo}` | `src/app/api/cms/{homepage,about,solutions,...}`, `src/lib/cms/server/*.server.ts`, `src/components/admin/**` (`RichTextEditor.tsx`, `MapLocationEditor.tsx` shared) | `plans/save-data-loss-hardening.md` |
| Marketplace | `/admin/marketplace/{products,products/new,products/[id],bulk-import,bulk-update,filters,specifications,categories,currencies,price-lists,availability,shop-config,checkout/*}` | `src/app/api/cms/products/**` (bulk-validate/submit/purge/revalidate), `src/lib/cms/{bulk-import,bulk-update}/**`, `BulkProductTable.tsx`, `src/app/admin/(dashboard)/marketplace/filters/page.tsx` (shared) | `marketplace/checkout/{coupons,freight,payments}` render `CheckoutUnavailable` placeholders |
| Media | `/admin/media` | `src/app/admin/(dashboard)/media/page.tsx` (shared), `src/lib/cms/server/{media-library,media-upload,media-import-url}.server.ts`, `src/lib/security/safe-remote-*.ts` | SSRF-safe import tested |
| Blog / News / Cases / Careers / Global presence | `/admin/{blog,case-studies,careers,global-presence}/**` | respective `src/app/api/cms/**` + `src/lib/cms/server/**` | |
| Forms & leads | `/admin/forms/{contact,quotes,newsletter}` | `src/app/api/cms/forms/**`, `src/lib/cms/server/forms.server.ts`, CRM forward | Purge cron |
| Customers | `/admin/customers`, `/customers/[companyId]` | `src/app/api/cms/customers/**` (reveal, status, members, invites, notes, export), `src/lib/cms/server/customers*.server.ts` | PII reveal endpoint audited |
| Orders (RFQ + paid) | `/admin/orders`, `/orders/[id]` | `src/components/admin/orders/{OrdersList,OrderDetail,QuotePanel,PaymentPanel}.tsx`, `src/app/api/cms/orders/**` (`transition`, `versions`, `messages`, `refund`, `payment/sync`, `payment/outbox/[id]/resend`, `export`), `src/lib/cms/orders/{export,refund,redact,payments.server}.ts`, `src/lib/cms/server/orders.server.ts` | Refund requires `payments:edit` + same-origin (`refund/route.ts:10`, `route.server.ts:24-26`); export rate-limited |
| Gateways | `/admin/settings/gateways` | `src/components/admin/payments/{GatewaysPage,GatewayAccountCard,SkuRoutesTable}.tsx`, `src/app/api/cms/payments/{gateways,gateways/[id],gateways/[id]/health,routes}/**`, `src/lib/cms/payments/{gateways,routes,route}.server.ts` | Secrets only via env presence |
| Users / roles / access control / audit | `/admin/users`, `/users/roles`, `/admin/access-control/**` (super admin), `/admin/audit-logs` | `src/app/api/cms/{users,access-control,casdoor-access,audit-logs}/**`, `src/lib/cms/server/{users,access-control,audit-logs}.server.ts` | |
| Settings | `/admin/settings/{general,localization,languages,social,privacy,integrations,email-templates,email-outbox,analytics,backups}` | `src/app/api/cms/settings/route.ts`, `src/lib/cms/server/{settings,email-outbox}.server.ts` | 11 children + Gateways |

### 1.5 Background (`vercel.json` crons, all `Authorization: Bearer CRON_SECRET`)
| Job | Schedule | Route | Lib |
|---|---|---|---|
| Email outbox | `*/5` | `src/app/api/cron/email-outbox` | `src/lib/email/{outbox.server,worker,providers/*}.ts` |
| CRM sync (forms/RFQ v1) | `*/15` | `src/app/api/cron/crm-sync` | `src/lib/crm/forward.server.ts` |
| Integration outbox (CRM v2 order events) | `*/5` | `src/app/api/cron/integration-outbox` | `src/lib/integrations/outbox.server.ts`, `src/lib/crm/order-events.server.ts` |
| Payments reconcile | `*/10` | `src/app/api/cron/payments-reconcile` | `src/lib/shop/payments/reconcile.server.ts` (expire + recover missed webhooks) |
| Customer quotes expiry / completeness reminder | hourly | `customer-quotes-expiry`, `customer-completeness-reminder` | `src/lib/account/**`, `src/lib/email/**` |
| Purges | daily 04:00–05:00 | `purge-forms`, `purge-careers`, `purge-product-history`, `purge-customer-invites`, `purge-email-outbox`, `purge-payment-webhooks` | retention (LGPD) |
| Webhooks (inbound) | on demand | MP webhook (above), Casdoor back-channel logout, `src/app/api/integrations/crm/products` (signed, CRM pull) | `src/lib/security/signed-request.ts` |

---

## 2. Scoring rubric (0–10 per criterion)

Anchors: **0–3** broken or absent / blocks a core task; **4–5** works but with visible gaps or no evidence; **6–7** solid, minor issues, partially tested; **8–9** robust, tested, documented; **10** exemplary and measured in production.

### A. User flows (shop / account / checkout)
| # | Criterion | 3 | 6 | 9 |
|---|---|---|---|---|
| A1 | Discover → product → quote list | filters/search lose state or hide products | works; persistence quirks; minor dead ends | SSR + client state consistent; MOQ/sale mode clear; e2e covered |
| A2 | RFQ checkout | submission fails for valid profile or lets invalid through | completeness gate + success dialog; some copy gaps | server-validated lines, confirmation e-mail, CRM forward, retries tested |
| A3 | Payment checkout | pay button appears when ineligible or redirect broken | eligibility reasons shown; test-mode gating; return page polls | live-tested with MP sandbox: approved/pending/rejected/expired/retry, stock reserve/release |
| A4 | Account lifecycle | cannot sign up / sign in / complete company | all steps work; some friction (e.g. unclear completeness) | code+password+Turnstile, team invites, orders, messages, privacy export/delete; e2e |
| A5 | Edge & error states | 500s / blank screens | friendly errors for main failures | every API error code mapped to copy; offline Supabase degrades gracefully; rate limits explained |

### B. Navigation & IA
| # | Criterion | 3 | 6 | 9 |
|---|---|---|---|---|
| B1 | Global nav / footer consistency | missing links per locale/device | inline desktop + drawer consistent; footer ok | identical IA across 4 locales, mobile and desktop verified by e2e |
| B2 | URL structure, redirects, 404 | dead legacy URLs, wrong status codes | clean URLs, 308 redirects; soft-404 (200) on streamed notFound | real 404 status everywhere, no soft-404 |
| B3 | Locale switching, canonical/hreflang | switch loses page or wrong hreflang | canonical + 4 hreflang + x-default on most pages | every indexable page, sitemap alternates, locale cookie secure |
| B4 | Internal linking & breadcrumbs (site ↔ shop) | shop unreachable from institutional pages | breadcrumbs on key pages; some CTAs generic `/shop` | deep links solutions → categories; breadcrumb everywhere |
| B5 | SEO metadata & structured data | duplicate titles, no sitemap | unique titles/descriptions; Product/Article/FAQ JSON-LD | Rich Results valid; sitemap complete; measured in Search Console |

### C. Admin
| # | Criterion | 3 | 6 | 9 |
|---|---|---|---|---|
| C1 | IA & navigation | editors cannot find features | logical groups; placeholders visible; some duplication | no placeholders, feature in one place, breadcrumbs correct |
| C2 | Editor reliability | data loss on save / concurrent edits | save guards; approvals; bulk validate | optimistic-concurrency, drafts, undo, bulk dry-run verified |
| C3 | Orders / payments / customers ops | cannot see paid orders or refund | filters, PaymentPanel, export, refund w/ confirm | reconciliation view, outbox resend, saved views, tested |
| C4 | RBAC UX | roles unclear / overrides unsafe | module matrix + overrides + super admin | per-action UI gating (`Can`) consistent with API |
| C5 | Observability | no audit/no logs | audit logs, email outbox, gateway health | failed webhooks/outbox surfaced with counts and alerts |

### D. Security
| # | Criterion | 3 | 6 | 9 |
|---|---|---|---|---|
| D1 | Authentication | weak sessions, no rate limit | getUser(), Turnstile, DB rate limits, MFA optional | MFA enforced for admins, Casdoor approvals, WAF rules documented and applied |
| D2 | Authorization & RLS | missing policies / service-role leaks | RLS forced on new tables; guards in every route | RLS tested against anon/auth JWTs in CI or scripted smoke |
| D3 | API hardening | unbounded bodies, no origin check | same-origin on writes, bounded JSON, zod, no-store | consistent helper used by 100% of routes; negative tests |
| D4 | Payments & webhooks | trusts client/query params | HMAC + replay window + dedupe + re-fetch + monotonic state | live sandbox evidence for all 11 checklist items in `plans/payments-gateways.md` |
| D5 | Platform headers / secrets / supply chain | secrets in client, no headers | nosniff, frame-ancestors, Permissions-Policy; env-only secrets | full CSP, pinned deps audited, remotePatterns minimal |

### E. Usability / accessibility / performance ("navegabilidade")
| # | Criterion | 3 | 6 | 9 |
|---|---|---|---|---|
| E1 | Accessibility | no skip link, multiple h1, contrast fails | skip link, single h1 on key pages, palette-only fixes | axe clean on 10 key routes, keyboard-only flows pass |
| E2 | Performance | LCP > 4 s mobile | ISR + edge cache; fonts/video optimised per plan | Lighthouse ≥ 90 mobile on 5 routes recorded in repo |
| E3 | Mobile usability | drawers/sheets unusable | drawer order verified; sheets work | mobile audit items closed (`docs/mobile-audit-report.md`) |
| E4 | Feedback, loading, empty states, i18n completeness | silent failures | toasts + loading + empty states; `i18n:check` green | every error code has copy in 4 locales; no English leakage |
| E5 | Consent / privacy UX | no banner / no choice | banner, opt-in analytics, re-consent | compact banner, preference centre, documented versions |

### F. Code structure / maintainability / tests
| # | Criterion | 3 | 6 | 9 |
|---|---|---|---|---|
| F1 | Module boundaries & ownership | cross-area imports everywhere | areas respected; shared files listed | enforced by lint rules / CODEOWNERS |
| F2 | Test coverage & quality | few tests | broad unit+route tests, e2e smoke offline | DB/RLS integration tests, contract tests for gateways |
| F3 | Documentation & runbooks | none | SECURITY/CASDOOR/SUPABASE present; some stale | runbooks current, migration list auto-generated |
| F4 | Type safety & validation | `any`, unchecked JSON | zod at boundaries, strict reads | shared schemas client/server, exhaustive unions |
| F5 | CI/CD & migrations discipline | manual deploys | CI lint/i18n/test/build/e2e; migrations by file | migrations applied by pipeline; prod/staging drift check |

---

## 3. Baseline scores (first pass, from reading — not from running)

Confidence: **H** read the code paths; **M** read part / inferred from tests and plans; **L** not inspected, inferred.

| Crit. | Score | Conf. | Evidence (file:line) / reasoning |
|---|---|---|---|
| A1 | 7 | M | SSR catalog + category routes + redirects (`src/lib/shop/listing-redirects.ts`, `sitemap.ts:104-151`); many unit tests in `src/lib/shop/__tests__/`; no e2e of add-to-quote persistence |
| A2 | 8 | M | `rfq/route.ts:46-116` validates config, identity, completeness, privacy; `validate-lines.server.ts` shared with payments; 3 route test files |
| A3 | 7 | M | `payments/checkout/route.ts` ignores client prices, dryRun, idempotency, test confirmation (l.144), fail-closed redirect (l.238-246); return page DB-only; e2e mocked only — **no live sandbox evidence yet** |
| A4 | 7 | M | `dal.server.ts:23-59` getUser + staff split; `send-code/route.ts` enumeration-safe; e2e `account-login.spec.ts` (13 tests), `account-portal.spec.ts` |
| A5 | 7 | M | Error codes mapped (`checkout/route.ts:196-204`); `src/app/[locale]/error.tsx`; unknown how many codes have copy in `checkout.json`/`account.json` (WP3/WP4 verify) |
| **A avg** | **7.2** | | |
| B1 | 7 | M | `Navbar.tsx:114-115` inline items (D1 done); drawer order e2e (`smoke.spec.ts:94-106`); footer CMS-driven |
| B2 | 6 | H | Redirects in `next.config.ts:37-64`; **soft-404**: dynamic `notFound()` streams under Suspense → HTTP 200 (`smoke.spec.ts:85-88`); `[...slug]` has `dynamicParams=false` so static slugs 404 correctly |
| B3 | 8 | M | `siteAlternates` on `[...slug]/page.tsx:96`; `sitemapAlternates` on every sitemap entry; secure `NEXT_LOCALE` (`proxy.ts:12-21`) |
| B4 | 6 | L | Breadcrumbs JSON-LD + visible (D5) per plan; solutions → `/shop/c/*` deep links depend on CMS data (B6 in score-8-plus) — unverified |
| B5 | 8 | M | OG default, icons, metadataBase (`layout.tsx:41-77`); JSON-LD builders in `src/lib/seo/jsonld.ts`; `site-seo`/`shop-seo` e2e |
| **B avg** | **7.0** | | |
| C1 | 6 | H | `navigation.ts`: 15 groups; Settings has 12 children; `Marketplace → Checkout → {coupons,freight,payments}` are `CheckoutUnavailable` placeholders (`marketplace/checkout/freight/page.tsx:6`) while real payments live under `Settings → Gateways`; Orders under Customers (decision nº7) |
| C2 | 7 | L | `plans/save-data-loss-hardening.md`, approvals (`change-requests`), bulk validate/submit; not re-read here |
| C3 | 7 | M | `OrdersList`/`PaymentPanel`, refund with permission + same-origin, export guard (rate limit 20/10 min, `route.server.ts:41-50`), `redact.ts`; no reconciliation report |
| C4 | 8 | M | `CMS_MODULES` incl. `payments`; `admin-path-module.ts` maps paths; super-admin-only sections; tests `require-cms-auth-access.test.ts`, `admin-access-integration.test.ts` |
| C5 | 7 | M | audit logs, email outbox page, gateway `last_webhook_at` / `last_invalid_webhook_at` (`webhook route.ts:77-80`), outbox resend; no alerting |
| **C avg** | **7.0** | | |
| D1 | 8 | M | Turnstile forwarded to GoTrue; DB rate limits; `CMS_REQUIRE_MFA` optional (`require-cms-auth.ts:121-134`); Casdoor approval + back-channel logout; 45 s session cache delays deactivation (`:30`) |
| D2 | 7 | M | RLS enabled+forced on 5 payments tables (`2026121702_payments_core.sql:193-214`); service-role only writes; **no automated RLS tests** (CI runs without Supabase, `ci.yml:20-23`); admin gate relies on `x-admin-pathname` header — proxy sets it (`proxy.ts:27-29`) but matcher excludes paths containing a dot (`proxy.ts:76`) → **verify spoofing on `/admin/<module>/<id>.x`** |
| D3 | 8 | H | `isSameOrigin` + `readBoundedJson` + zod + `noStoreHeaders` in payments and account routes; `paymentsRoute` wrapper; `/api/*` no-store header (`next.config.ts:84-97`) |
| D4 | 8 | M | HMAC manifest + replay window + dedupe + re-fetch + `checkPaymentMatchesAttempt` + "other_payment" guard (`webhook route.ts:19-36,65-85`); mock gateway fails closed (`mock-gateway.ts`); kill switch does not block settlement (l.102) — correct. Pending: live sandbox run |
| D5 | 6 | H | CSP is only `frame-ancestors` (`next.config.ts:22-25,78-80`); `images.unsplash.com` allowed in production (`:119-122`); `Permissions-Policy` ok; `poweredByHeader:false`; secrets env-only |
| **D avg** | **7.4** | | |
| E1 | 7 | M | Skip link in layout (`layout.tsx:126-131`); `a11y-smoke.spec.ts` checks single h1 + first tab stop on 5 routes; contrast fixes planned/applied (A13/D13) — axe not in CI |
| E2 | 6 | L | `docs/perf-budget.md` + `scripts/lighthouse.mjs` exist; ISR 86400 + tag revalidation; results after fonts/video changes not recorded in repo |
| E3 | 6 | L | `docs/mobile-audit-report.md` exists; only drawer-order e2e at 390 px |
| E4 | 7 | L | `i18n:check` in CI; 37 namespaces; `SERVER_ONLY_NAMESPACES` trimming; coverage of error codes → copy unverified |
| E5 | 8 | M | Pre-paint consent script, conditional analytics, re-consent in portal layout (`account/(portal)/layout.tsx:14-17`) |
| **E avg** | **6.8** | | |
| F1 | 8 | H | Areas and shared files defined in `AGENTS.md`; `server-only` imports; `lib/shop/payments` cleanly separated from `lib/cms/payments` |
| F2 | 7 | H | ~240 vitest files (`src/lib/cms` > 100, `src/app` 53, others 86); 11 e2e specs / 49 tests, offline harness (`playwright.config.ts:26-34`); **no DB/RLS integration tests**, admin e2e minimal |
| F3 | 6 | H | `docs/SECURITY.md` good; `docs/SETUP-STAGING.md:15-30` lists migrations only to `20261007` while 41 files exist (stale); payments env vars documented only in plan |
| F4 | 8 | M | zod at API boundaries, `strict-read.ts` + `CmsReadError`, typed RPC payload mapping |
| F5 | 7 | H | `ci.yml` lint/i18n/test/build + e2e; migrations applied by hand (memory: prod pending SQL); no drift check; branch protection documented not verified |
| **F avg** | **7.2** | | |

**Overall first-pass: 7.1 / 10.** Lowest: Admin IA placeholders (C1), platform CSP/remote images (D5), soft-404 (B2), perf/mobile unmeasured (E2/E3), stale docs (F3).

---

## 4. Review work packages (parallel, non-overlapping)

Common output format for every package (one markdown table in the reviewer's report, plus a scores block):

```
| id | severity (blocker/high/medium/low) | impact 1–5 | difficulty S/M/L | area/owner (builder-site|builder-shop|builder-admin|i18n|security) | file:line | finding | fix |
Scores: <criterion> = <0–10> (confidence H/M/L, evidence file:line) — for every criterion the package owns.
```
Rules: severity **blocker** = blocks launch or exposes data/money; **high** = user-visible failure or security weakness on a main flow; **medium** = degraded UX/SEO/maintainability; **low** = polish. Cite `file:line` for every finding. Do not fix; do not run `git stash`. Read `node_modules/next/dist/docs/` before asserting Next.js behaviour.

| WP | Scope (paths / routes) | What to check | Rubric criteria scored | Model effort |
|---|---|---|---|---|
| **WP1 Public site, SEO, i18n** | `src/app/[locale]/**` except `shop/**`, `checkout/**`, `account/**`; `src/components/{sections,about,solutions,blog,news,case-studies,timeline,contact,faqs,legal,privacy,work-with-us,layout,layouts,brand,seo}`; `src/lib/seo/**`; `src/app/sitemap.ts`; `src/app/{not-found,layout}.tsx`; `src/constants/**`; `src/content`; `src/styles`; `messages/en/*` except `shop/checkout/account/admin/emails`; `e2e/{smoke,site-seo,a11y-smoke}.spec.ts` | Nav/footer parity across 4 locales + mobile; soft-404 on dynamic slugs (status code); canonical/hreflang/x-default per page; JSON-LD validity; sitemap completeness (`/faqs`, work, case studies, no external news); 404 page metadata; contrast on institutional sections (palette only); skip link + single h1; cookie banner size; `pt-BR` legal text presence; consent before analytics; i18n: English leakage in non-en locales (spot 20 keys) | B1 B2 B3 B4 B5 · E1 E3 E5 (public) · F3 (public docs) | low |
| **WP2 Shop catalog → RFQ** | `src/app/[locale]/shop/**`; `src/components/shop/**`; `src/components/checkout/**` **except** `CheckoutReturn.tsx`, `PaymentTestDialog.tsx`; `src/contexts/ShopContext.tsx`, `src/contexts/shop/**`; `src/lib/shop/**` **except** `payments/**`; `src/app/api/shop/{catalog,products,popular,rfq}/**`; `data/shop`; `messages/en/{shop,checkout}.json` (RFQ keys); `e2e/{shop-seo,checkout-gate}.spec.ts` | Filter/search/sort URL state and back-button; market (country/currency) switch keeps cart; sale modes (`quote`/`stock`/sample) on card, PDP, cart, checkout; MOQ clamp; price display (indicative vs local, decimals); SSR vs client catalog divergence; RFQ route: validation, rate limit (`assertFormRateLimit`), Turnstile in anonymous mode, CRM forward, e-mails; quick order and delivery fields; empty/loading states; catalog export toggles; cache tags on CMS writes; `useShopCommands.ts` complexity | A1 A2 A5 (shop part) · B4 (shop links) · E2 E4 (shop) | medium |
| **WP3 Payments end-to-end (shop + admin + crons + migrations)** | `src/app/api/shop/payments/**`; `src/lib/shop/payments/**`; `src/lib/shop/checkout/{payment,validate-lines.server}.ts`; `src/components/checkout/{CheckoutReturn,PaymentTestDialog}.tsx` + payment branch of `CheckoutPage.tsx`/`CheckoutStickyBar.tsx` (read-only overlap acknowledged — WP2 does not score payment UI); `src/app/[locale]/checkout/return/**`; `src/app/api/cms/payments/**`; `src/app/api/cms/orders/[id]/{refund,payment}/**`, `src/app/api/cms/orders/export/**`, `[id]/export`; `src/lib/cms/payments/**`; `src/lib/cms/orders/{refund,payments.server,export,redact}.ts`; `src/components/admin/payments/**`, `src/components/admin/orders/PaymentPanel.tsx`; `src/app/api/cron/{payments-reconcile,integration-outbox,purge-payment-webhooks}/**`; `src/lib/integrations/**`; `src/lib/crm/order-events.server.ts`; `supabase/migrations/2026121701..06*.sql`; `e2e/checkout-payments.spec.ts`; `plans/payments-gateways.md` | Every acceptance criterion in `plans/payments-gateways.md` against code; state machine monotonicity; stock reserve/release/oversold paths in `2026121703_payments_rpcs.sql`; webhook: signature window, dedupe key, re-fetch, amount/currency/external_reference checks, 404 handling, 5 s budget; reconcile cron local-expiry rules; outbox backoff/dead; refund idempotency + audit log; export PII (`sensitive=1`) auditing; gateway API never returns secrets; admin test/live badge; `PAYMENTS_ENABLED` semantics; `APP_BASE_URL` derivation (`base-url.ts`); e-mails for pending/received/failed; portal "Pay now" retry; i18n of all `checkout.payment.*`, `checkout.return.*`, `admin.payments.*` keys | A3 · C3 (payments part) · D4 · F2 (payments tests) | medium |
| **WP4 Customer account & auth** | `src/app/[locale]/account/**`; `src/components/account/**`; `src/app/api/account/**`; `src/app/auth/**`; `src/lib/account/**`; `src/lib/supabase/{customer-session,middleware,cookie-options,server,client}.ts`; `src/lib/security/{auth-captcha.server,auth-rate-limit.server,turnstile.server,account-next,password,email,privacy-notice}.ts`; `src/lib/email/**`; `src/app/api/cron/{email-outbox,customer-quotes-expiry,customer-completeness-reminder,purge-customer-invites,purge-email-outbox}/**`; `supabase/migrations/2026120901..06*.sql`, `20261210_auth_rate_limits.sql`; `messages/en/{account,emails}.json`; `e2e/{account-login,account-portal}.spec.ts` | Signup code → profile bootstrap → company → addresses → completeness; password set/change rules; Turnstile flow when site key missing; rate-limit keys and windows; staff-account vs customer separation; team invites token lifecycle; orders transitions allowed to customers; messages/documents access (RLS + route guards); privacy export/delete; e-mail templates rendering in 4 locales; outbox worker retries/dedupe; cookie flags; `auth/account/callback` open-redirect safety (`isLocale`, `next`) | A4 A5 (account part) · D1 D2 (customer side) · E4 (account) | medium |
| **WP5 Admin CMS, RBAC, editors** | `src/app/admin/**`; `src/components/admin/**` **except** `payments/**`, `orders/PaymentPanel.tsx`; `src/app/api/cms/**` **except** `payments/**`, `orders/[id]/{refund,payment}/**`, `orders/export/**`, `orders/[id]/export`; `src/app/api/auth/casdoor/**`; `src/lib/cms/**` **except** `payments/**`, `orders/{refund,payments.server,export,redact}.ts`; `src/lib/auth/casdoor/**`; `data/cms`; `supabase/migrations/2026{08..11}*.sql`, `20261204_cms_casdoor_sso.sql`, `20261205*`, `20261214*`; `messages/en/admin.json`; `e2e/{admin-careers,admin-customers-orders-outbox,rich-text-lists}.spec.ts` | Admin IA: placeholders (`marketplace/checkout/*`), Settings overload, Orders under Customers, breadcrumbs for nested routes; gate: `x-admin-pathname` trust + proxy matcher dot-exclusion (attempt spoof on `/admin/users/<id>.x`), 45 s session cache vs deactivation, MFA flag; `Can`/API parity for every write route (sample 15); approvals bypass paths; bulk import/update validation and pace; media import SSRF guards; customers PII reveal audit; audit-log coverage of destructive actions; Casdoor approval/back-channel; data-loss guards in `RichTextEditor`, `MapLocationEditor`, `BulkProductTable`; admin i18n completeness | C1 C2 C3 (non-payments) C4 C5 · D1 D2 (admin side) · F4 (admin validation) | medium |
| **WP6 Platform, headers, data layer, maintainability** | `src/proxy.ts`; `next.config.ts`; `vercel.json`; `package.json`; `.github/**`; `scripts/**`; `src/lib/security/{signed-request,safe-remote-fetch,safe-remote-image,public-request,http-cache,rate-limit,client-ip,runtime,site-origin,public-error,admin-next}.ts`; `src/lib/supabase/{env,admin}.ts`; `src/app/api/cron/{purge-forms,purge-careers,purge-product-history,crm-sync}/**`; `src/app/api/integrations/**`; `src/app/api/map-locations/**`; `supabase/{schema.sql,cms-schema.sql,diagnostics/**}`; `docs/**`; `plans/**` (status hygiene); `e2e/{fixtures,global-setup}.ts`, `playwright.config.ts`, `vitest.config.ts`; `public/**` | CSP completeness (script/style/img/connect/frame-src for Turnstile, MP, Supabase, Vercel analytics), HSTS (Vercel default?), `images.unsplash.com` in prod, `remotePatterns` scope; proxy matcher gaps (dotted paths, `/auth`), locale cookie; cron auth helper duplication (`cron-auth.ts` vs `isValidBearer`); dependency audit (`xlsx` 0.18.5 known advisories, `nodemailer`, `sanitize-html`), lockfile pinning; CI gaps (no DB tests, no axe/Lighthouse); migrations: ordering, idempotency, `SETUP-STAGING.md` stale list, prod-pending SQL handover; docs currency; plan statuses; test flakiness (`fullyParallel:false`) | D3 D5 · F1 F2 (harness) F3 F5 · E2 (measurement tooling) | low |

Overlap guard: WP3 owns everything payments (shop + admin + crons + payments migrations); WP5 explicitly excludes those files. WP2 scores RFQ/catalog UI only; WP3 scores payment UI. WP4 owns `src/lib/email/**`; WP6 owns non-auth security helpers. `supabase/migrations` split by date ranges above (2026-08..11 + 1204/1205/1214 → WP5; 1209xx + 1210 auth → WP4; 1217xx → WP3; schema/diagnostics → WP6).

---

## 5. Payments & logistics readiness

### 5.1 Payments (Mercado Pago BR, Phase 1 shipped in test mode)
**Implemented (verified in code):** eligibility + server validation, idempotent attempt creation (RPC), stock reservation/release, HMAC webhook with replay window + dedupe + re-fetch + amount/currency checks, monotonic state machine, reconcile cron (expire + recover), integration outbox CRM v2 with backoff, admin Gateways (health, env presence, routes), Orders filters/PaymentPanel/refund/export, portal `awaiting_payment`/`paid` + retry, e-mails, kill switch, test-mode confirmation dialog, mock gateway fail-closed, unit + route tests + mocked e2e.

**Needs owner data / bureaucracy (cannot be built):**
1. MP **Oboya Recycling** live credentials (`MP_BR_RECYCLING_ACCESS_TOKEN`, `MP_BR_RECYCLING_WEBHOOK_SECRET`) and test credentials; test buyer/seller accounts.
2. Webhook registered in the MP panel to `https://www.oboya-horticulture.com/api/shop/payments/webhooks/mercadopago/mp-br-recycling` for `payment` + `topic_chargebacks_wh` (Vercel Preview is blocked by Deployment Protection — test on prod domain with `environment=test`).
3. Vercel env: `PAYMENTS_ENABLED=true`, `APP_BASE_URL`, MP vars, `CRM_ORDER_EVENTS_URL`, `CRM_ORDERS_INCLUDE_PII` (false until DPA), staff notification e-mail (see memory "Pending env reminders").
4. Apply migrations `2026121701`…`2026121706` on the production Supabase project (see memory "Prod pending SQL"); confirm `customer_order_transition` recreation did not break RFQ.
5. Legal entity name + CNPJ + `statement_descriptor` (≤ 13 chars) for Recycling; Ecovaso account stays disabled; Ecovaso SKU list for `payment_sku_routes`.
6. **Legal texts**: refund/cancellation policy and terms of sale — `src/lib/cms/repositories/legal-pages-repository.ts` defaults contain no payment/refund wording (grep = 0). Must be published via Admin → Website → Terms/Privacy (pt-BR is the LGPD controlling version).
7. **Fiscal**: NF-e/NFS-e emission and taxes are not handled by the gateway or the site (plan "Ainda sem solução"). Decide: manual emission from ERP per paid order, or defer online payment to a later date.
8. Chargeback/mediation operating procedure (read-only + `needs_staff_action` today).
9. MP "integration quality" review and Pix `date_of_expiration` confirmation (`[verify]` items in plan).

**Can be built now (if the review flags them):**
- Live-sandbox test script/checklist automation (the 11-item "Checklist segunda") recorded as a go-live artefact.
- Admin alert/badge when `last_invalid_webhook_at` is recent or `integration_outbox` has `dead` rows (C5).
- Reconciliation export (MP settlement vs `payment_attempts` fee/net) — Phase 3 candidate, S/M effort.
- Copy audit of every `payment_unavailable` reason and error code (`insufficient_stock`, `too_many_open_attempts`, `company_blocked`, `gateway_error`, `already_paid`) in 4 locales.
- Visible "test mode" banner on the public checkout while `environment=test` (dialog exists; confirm persistent badge).
- Refund policy block rendered on `/checkout` and return page from legal CMS once text exists.

### 5.2 Logistics / freight
**State:** `quoteFreight()` is a stub returning `not_configured` (`src/lib/shop/checkout/freight.ts:3-13`); admin `Marketplace → Checkout → Freight/Coupons/Payments` are `CheckoutUnavailable` placeholders; checkout copy says "Freight is arranged with you after the order" (`messages/en/checkout.json:127`) and the paid e-mail repeats it (`:163`); product logistics fields exist (`20261214_cms_products_logistics.sql`, PDP `PackagingLogistics.tsx`).

**Needs owner data / bureaucracy:** carrier contracts or freight tables per region/Incoterm; who pays freight on paid orders; NCM/HS codes per SKU (fields exist, data pending); export documentation flow; decision whether `Marketplace → Checkout` placeholders stay visible at launch.

**Can be built now:** (a) hide or label the three placeholder admin pages as "coming soon" (S); (b) fixed-table freight by region as an optional Phase 2 behind a toggle (M) — only if tables are provided; (c) surface "freight arranged after order" also in the portal order detail and in the RFQ success dialog (S); (d) PDP/card show pack/pallet data where filled (done — verify).

---

## 6. 10-day launch skeleton (2026-12-21 → 2026-12-31)

| Day | Date | Phase | Work | Gate |
|---|---|---|---|---|
| 0 | Sun 21 | Plan | This document; orchestrator approves WP split | Plan approved |
| 1 | Mon 22 | Review wave + MP test day | WP1–WP6 run in parallel (reviewers); owner + builder-shop run the 11-item MP sandbox checklist on prod domain with test credentials | All 6 reports in; MP checklist results logged in `plans/payments-gateways.md` |
| 2 | Tue 23 | Triage | Orchestrator merges findings, dedupes, assigns to builders; blockers/high first; owner decides fiscal (NF-e) and legal-text path | Triage table with owner per finding |
| 3 | Wed 24 | Fix wave 1 | Builders fix all **blocker** + **high** (parallel by area, shared files one-at-a-time); i18n after builders | lint + i18n:check + test + build green |
| 4 | Thu 25 | Buffer (holiday) | No new code; owner content block (B1–B10 of `score-8-plus.md`, legal texts in admin, Ecovaso SKU list) | — |
| 5 | Fri 26 | Re-review + fix wave 2 | reviewer + security-reviewer on wave-1 diff; fix **medium** that touch main flows; apply prod migrations on a staging copy first | No open blocker/high; migrations dry-run ok |
| 6 | Sat 27 | Measurement | Lighthouse (`npm run lighthouse`) on 5 routes mobile/desktop, axe on 10 routes, `test:e2e`; record numbers in this plan | Perf ≥ 85 mobile, A11y/SEO ≥ 95 or documented exceptions |
| 7 | Sun 28 | Freeze | Branch freeze: only blocker fixes; PR to `main` prepared (**push to main needs explicit approval**) | Freeze declared |
| 8 | Mon 29 | Go-live prep | Prod migrations applied; Vercel env vars set (payments, CRM, staff e-mail, Turnstile, Supabase CAPTCHA); MP webhook URL switched to prod secret; `environment=live` on `mp-br-recycling` **only if** fiscal/legal gates pass; health check in admin; WAF rate-limit rules; Search Console sitemap resubmit | Go-live checklist 100% ticked |
| 9 | Tue 30 | Soft launch | Deploy `main`; real purchase of a low-value SKU by the owner; refund it; verify e-mails, CRM outbox, portal; monitor crons/outbox/webhook rejects for 24 h | Live transaction round-trip ok |
| 10 | Wed 31 | Go / no-go | Decision meeting; if no-go on payments: keep `PAYMENTS_ENABLED=false` (RFQ-only launch) and launch site + shop anyway | Decision recorded in this plan |

### Go / no-go criteria
**Site + shop (RFQ) — GO when:** no open blocker/high in WP1, WP2, WP4, WP5, WP6; `npm run lint && npm run i18n:check && npm test && npm run build && npm run test:e2e` green on the release commit; SECURITY.md §5 smoke tests pass on prod; Lighthouse mobile ≥ 85 on `/en`, `/en/shop`, one category, one PDP; owner content block B1–B3, B10 done; legal pages published in en + pt-BR.
**Online payments — GO when (all):** live round-trip (approve + refund) succeeded on prod; webhook signature rejects logged and valid events applied; reconcile cron ran at least twice without errors; refund/cancellation policy published; fiscal path (NF-e) decided and operable by staff; `CRM_ORDER_EVENTS_URL` set or explicitly deferred; staff notification e-mail set. Otherwise launch with `PAYMENTS_ENABLED=false`.
**Hard NO-GO:** any unresolved blocker in D2/D4; prod migrations not applied; secrets in client bundle; RLS disabled on any customer/payment table.

---

## Tasks
| # | Task | Agent | Files | parallel |
|---|---|---|---|---|
| 1 | WP1 review (public site, SEO, i18n) — report per §4 format | reviewer | read-only, scope in §4 | yes |
| 2 | WP2 review (shop catalog → RFQ) | reviewer | read-only | yes |
| 3 | WP3 review (payments end-to-end) | security-reviewer | read-only | yes |
| 4 | WP4 review (customer account & auth) | security-reviewer | read-only | yes |
| 5 | WP5 review (admin CMS, RBAC, editors) | reviewer (+ security-reviewer for gate findings) | read-only | yes |
| 6 | WP6 review (platform, headers, data layer, maintainability) | security-reviewer | read-only | yes |
| 7 | Triage + fix-wave plans (`plans/site-review-fixes-wave1.md`, `-wave2.md`) | planner | `plans/*` | no (after 1–6) |
| 8 | MP sandbox checklist execution + log | builder-shop + owner | `plans/payments-gateways.md` (log section) | yes (with 1–6) |
| 9 | Measurement run (Lighthouse/axe/e2e) and record in this plan | builder-site | `plans/site-review-2026-12.md` (§6 numbers) | no (day 6) |

## i18n
New/changed keys in `messages/en/`: none (review-only plan). Fix waves will list their own keys.

## Acceptance criteria
- [ ] Six reviewer reports delivered in the §4 format, each with scores for its owned criteria and `file:line` evidence; no two packages report the same file.
- [ ] Consolidated findings table with severity/impact/difficulty/owner; every blocker/high has an assigned builder and a wave.
- [ ] Baseline table in §3 updated with reviewer scores (second column "Reviewed") by day 2.
- [ ] MP checklist (11 items) results recorded with pass/fail per item by day 1–2.
- [ ] §6 measurement numbers recorded by day 6; go/no-go decision recorded by day 10.
- [ ] lint + i18n:check + test + build (+ e2e) pass on the release commit.

## Risks / notes
- **Auth/RLS/API/secrets (security-reviewer mandatory):** WP3, WP4, WP6 touch `src/app/api/**`, `src/lib/security`, `src/lib/supabase`, `supabase/**`, `src/app/auth`. Specific items to verify: admin gate header trust vs proxy matcher dot-exclusion (`src/proxy.ts:76`, `src/app/admin/(dashboard)/layout.tsx:20`); 45 s CMS session cache after deactivation; CSP limited to `frame-ancestors`; `images.unsplash.com` allowed in prod; `xlsx@0.18.5` advisories; no automated RLS tests (CI offline).
- **Payments cutover depends on the owner:** credentials, webhook registration, prod migrations, legal/fiscal texts; none can be done by agents. Preview deployments cannot receive MP webhooks.
- **Soft-404:** dynamic `notFound()` under Suspense returns 200 + noindex; fixing may require moving `notFound()` before streaming or `generateStaticParams`/`dynamicParams` changes — Next 16 docs must be consulted (`node_modules/next/dist/docs/`).
- **Holiday calendar:** Dec 24–25 and Dec 31 reduce effective days to ~7; wave 2 must be medium-only.
- **Never push to `main` (prod) without explicit approval for that commit** (memory rule). Keep `.env*` unread; this plan references env var names only.
- **Shared files (rule 7):** fix waves must serialise edits to `useShopCommands.ts`, `BulkProductTable.tsx`, `RichTextEditor.tsx`, `MapLocationEditor.tsx`, `faqs-repository.ts`, `marketplace/filters/page.tsx`, `media/page.tsx`, and each `messages/en/<namespace>.json`.
- Docs drift: `docs/SETUP-STAGING.md` migration list stops at `20261007`; regenerate during wave 2 (WP6 finding expected).
