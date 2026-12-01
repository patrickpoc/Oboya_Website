# Casdoor sign-in for the admin CMS

The admin (`/admin`) accepts the Oboya unified account (Casdoor) next to the
existing email/password sign-in. The flow is the one used by Oboya CRM: a direct
OIDC authorization-code flow with PKCE, a normal Supabase session afterwards (so
`auth.uid()`, RLS and `requireCmsAuth` are unchanged), and Super Admin approval
before any Casdoor identity can open the admin.

## How it works

| Step | Route / code |
|---|---|
| Start sign-in or link | `GET /api/auth/casdoor/login` (`?intent=link` from `/admin/profile`) |
| Code exchange, profile fetch, session | `GET /api/auth/casdoor/callback` → `src/lib/cms/server/casdoor.server.ts` |
| Sign-out (Supabase + Casdoor end-session) | `GET /api/auth/casdoor/logout` (topbar logout) |
| Back-channel logout receiver | `POST /api/auth/casdoor/backchannel-logout` |
| Review queue | Admin → Users (Super Admin only), `GET/PATCH /api/cms/casdoor-access` |
| Link state, sync, unlink | Admin → Profile, `GET/POST/DELETE /api/cms/me/casdoor` |

- **First sign-in**: the callback matches the Casdoor email to an existing admin
  user, or creates an auth user plus an **inactive** `cms_user_profiles` row, and
  files a pending request in `cms_casdoor_access_requests`. No session is opened.
- **Approval**: a Super Admin picks the role in Admin → Users. A new account is
  activated with that role; an existing account keeps its role and status and
  only gets the Casdoor identity attached. Rejected identities never get a session.
- **Later sign-ins**: the Casdoor `sub` is bound in `cms_casdoor_sessions`, so a
  changed Casdoor email still reaches the same account. Each sign-in stores the
  verified Casdoor snapshot in the auth user's `user_metadata` (`casdoor_*`) and
  fills **empty** profile fields: name, job title, phone, country code, company
  and avatar. Values edited in the CMS are never overwritten.
- **Sync from Casdoor** (Profile page): copies the Casdoor name and job title
  into the profile and fills empty contact fields.
- **Unlink**: removes the binding and revokes the approval (re-linking needs a new
  review). Accounts created by Casdoor must set a password first: Profile → Change
  password accepts an empty current password only while such an account has none.
- **Back-channel logout**: Casdoor's signed logout token records `logout_at`; any
  admin session opened before it is rejected by the session guard.

## Setup

1. Run `supabase/migrations/20261202_cms_casdoor_sso.sql`.
2. In Casdoor, create an application for the website (do not reuse the CRM app):
   - Grant types: Authorization Code. Token format: JWT.
   - Redirect URLs (scheme/host/port/path are matched, query strings ignored):
     `https://<site>/api/auth/casdoor/callback` and `https://<site>/admin/login`
     (add the `http://localhost:3000/...` pair for local development).
   - Backchannel logout URL: `https://<site>/api/auth/casdoor/backchannel-logout`.
   - If "Token fields" is set, it must include `id` and `email` (it also
     whitelists `/api/userinfo`).
3. Set the environment (Vercel → Settings → Environment Variables):
   `CASDOOR_CLIENT_ID`, `CASDOOR_CLIENT_SECRET`, `NEXT_PUBLIC_SITE_URL`, and the
   existing `SUPABASE_SERVICE_ROLE_KEY` (required: sessions are minted through the
   Supabase admin API). Optional variables are listed in `.env.example`.
4. Redeploy. `GET /api/auth/casdoor/backchannel-logout` returns
   `{"configured":true}` when the credentials are present.

## Filters

`CASDOOR_ALLOWED_EMAIL_DOMAINS`, `CASDOOR_ALLOWED_USER_TYPES` (default
`normal-user`), `CASDOOR_FORBIDDEN_USER_TAGS` and `CASDOOR_ALLOWED_ORGANIZATIONS`
reject identities before a review request is written. They narrow the queue; they
never replace the approval. Casdoor guests have type `normal-user` and tag
`guest-user`: set `CASDOOR_FORBIDDEN_USER_TAGS=guest-user` to reject them outright.
For the current Casdoor organization use `oboyadev`, not `oboya`.

## Troubleshooting

- **`casdoor_oauth_token` / 403 in the logs**: the issuer hostname is behind a
  Cloudflare challenge that Vercel cannot solve. Set `CASDOOR_API_ORIGIN` to a
  hostname of the same Casdoor server without the challenge; the browser hops
  (authorize, logout) stay on the issuer.
- **Casdoor refuses the logout redirect**: `<site>/admin/login` is not registered
  as a Redirect URL.
- **Behind nginx/OpenResty and the callback returns 502 "too big header"**: the
  callback clears five flow cookies and sets the ID token cookie; raise
  `proxy_buffer_size 32k; proxy_buffers 8 32k; proxy_busy_buffers_size 64k;`.
