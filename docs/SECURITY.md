# Production security runbook

Canonical site: `https://www.oboya-horticulture.com`.

Apply this checklist at deploy time. Code patches alone do not close RLS findings if the SQL is not applied to the live Supabase project.

## 1. Supabase Authentication

- Disable public signups (Authentication → Providers → Email → **Confirm email** as needed; turn **off** “Allow new users to sign up”).
- Keep **email** as the only provider unless a new provider is explicitly approved.
- Supabase Auth **CAPTCHA ON** (Dashboard → Authentication → Attack Protection → Turnstile, with the Turnstile **secret** key). The anon key is public, so GoTrue (`/auth/v1/otp`, `token?grant_type=password`, `/recover`, signup/resend) must enforce the captcha itself. Our routes only forward the token (single-use: never verified twice): `signInWithOtp` in `/api/account/auth/send-code` (create, code sign-in, forgot password, resend), `signInWithPassword` in `/api/account/auth/password/sign-in`, `/api/cms/auth/sign-in` and `/api/cms/me/change-password` (current-password check), `resetPasswordForEmail` in `/api/cms/auth/forgot-password`. `verifyOtp`, refresh and `updateUser` need no token. Our own `verifyTurnstile` (`src/lib/security/turnstile.server.ts`; checks success, hostname = `NEXT_PUBLIC_SITE_URL` host/www/Vercel hosts, localhost only off-hosting, and `action`) is used only by the legacy anonymous RFQ. Widget actions: `send-code`, `account-signin`, `admin-signin`, `admin-forgot`, `admin-password`, `rfq`. Cloudflare widget mode: **Invisible** (rendered `interaction-only`, no reserved space).
- Auth routes (`/api/account/auth/*`, `/api/cms/auth/*`) use the shared DB limiter `bump_rate_limit` (migration `20261210_auth_rate_limits.sql`, service role only) per IP and per e-mail (send-code per e-mail alone). Server calls reach GoTrue from shared Vercel egress IPs: raise Supabase Auth per-IP rate limits accordingly and add Vercel WAF rate-limit rules on `/api/account/auth/*` and `/api/cms/auth/*`.
- Admin reset `redirectTo` is built from `NEXT_PUBLIC_SITE_URL` (Host header never used on hosting; missing → 503). Admin sign-in keeps the session only for an active `cms_user_profiles` row or `app_metadata.account_type = "staff"`.
- Require **MFA (Authenticator)** for `super_admin` and `admin`. After MFA is enrolled for those accounts, set `CMS_REQUIRE_MFA=true` on Vercel so `requireCmsAuth` demands AAL2.

## 2. Passwords

- Rotate every Auth password. No account may use the old default `Oboya2026`.
- New CMS users receive a one-time random password from the admin UI; they must change it on first login (`app_metadata.must_change_password`).
- Bootstrap an admin only with `ADMIN_PASSWORD` (scripts) / `CMS_BOOTSTRAP_ADMIN_EMAIL` (first profile). Never document a default password.

## 3. Database (RLS)

Apply, in order, on the project linked to Vercel:

- `supabase/migrations/20260914_cms_rls_hardening.sql`
- `supabase/migrations/20260914_cms_form_rfq_reference.sql`

Confirm:

- Anonymous REST insert into `cms_form_submissions` returns 401/403.
- Authenticated non-staff JWTs cannot `SELECT` form submissions.
- Users cannot self-promote `role` or `status` on `cms_user_profiles`.

## 4. Vercel

- Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`.
- **Required:** `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` (both Turnstile keys; the same secret also goes into Supabase Auth → CAPTCHA). Without the site key the widget does not render and every hosted auth call fails with `captcha`.
- Optional: `CMS_REQUIRE_MFA=true`, `CMS_BOOTSTRAP_ADMIN_EMAIL`.
- Apply `supabase/migrations/20261210_auth_rate_limits.sql` before deploying.
- Firewall / WAF: rate-limit `POST /api/shop/rfq`, `POST /api/cms/forms`, `POST /api/account/auth/*` and `POST /api/cms/auth/*`. Enable Attack Challenge if those paths flood.
- Daily cron `GET /api/cron/purge-forms` is defined in `vercel.json` (Authorization: `Bearer CRON_SECRET`).

## 5. Smoke tests after deploy

- Next.js version on the deployment is **≥ 16.3.3** (this repo pins 16.4.6).
- `GET /api/cms/users` unauthenticated → 401 `{ "error": "Unauthorized" }` with **no** `debug` / `serviceRole` fields.
- `GET /api/cms/dashboard` unauthenticated → 401.
- `POST` contact/RFQ without privacy acknowledgement → 400.
- Response headers on `/admin/login`: `X-Content-Type-Options: nosniff`, `Content-Security-Policy` includes `frame-ancestors`, and `Content-Security-Policy-Report-Only` carries the full policy (promote it to enforced once the browser console shows no violations).
- `robots.txt` disallows `/admin` and `/api`.
- Image remote host is the project’s Supabase hostname, not `*.supabase.co`; `images.unsplash.com` is allowed in development only.

## 6. LGPD operations

- Privacy contact: `info@oboya.cc` until a dedicated mailbox exists.
- Inquiry/RFQ rows without a contract are purged after 12 months (cron) or via Admin → Forms → Delete / Anonymize.
- Cookie notice records consent in `oboya_cookie_consent` (necessary + optional analytics). Vercel Analytics loads only if analytics is accepted. Details are in the Privacy Policy.
- Portuguese (`pt-BR`) privacy policy is the LGPD controlling version alongside English.

## 7. Payments (Mercado Pago Checkout Pro, phase 1)

Server-only env (never `NEXT_PUBLIC_`; names in `.env.example`): `APP_BASE_URL` (public https base for back_urls and webhook), `PAYMENTS_ENABLED` (only the literal `true` enables payments), per-account `MP_BR_<ACCOUNT>_ACCESS_TOKEN` and `MP_BR_<ACCOUNT>_WEBHOOK_SECRET`, `CRM_ORDER_EVENTS_URL` / `CRM_ORDERS_SECRET` for the order outbox. `PAYMENTS_MOCK_GATEWAY` is for local dev and e2e only and is ignored on Vercel production.

Apply migrations `2026121701` to `2026121706` (outbox, payments core, RPCs, permissions, admin RPCs) before enabling payments. Crons in `vercel.json`: `payments-reconcile`, `integration-outbox`, `purge-payment-webhooks`, `retry-auth-deletion` (retries `auth.users` deletion for anonymized accounts; logs pending/removed/failed) (all `Bearer CRON_SECRET`, constant-time check in `src/lib/security/cron-auth.ts`).

Runbook:
- Payment only counts after a signed webhook (HMAC checked against the account webhook secret) and a re-fetch from the MP API; the return page never marks an order paid.
- Webhook not arriving: Admin → Gateways → last webhook and health check; then Orders → payment → Sync (re-fetches from MP). `payments-reconcile` also retries stale attempts.
- Rotate a token or webhook secret: update the Vercel env var, redeploy, run the gateway health check, then confirm a test payment in sandbox first.
- Incident / kill switch: set `PAYMENTS_ENABLED` to anything other than `true` and redeploy; checkout falls back to RFQ.
- Refunds are issued from Admin → Orders (permission `payments:edit`); the final status arrives via webhook.
