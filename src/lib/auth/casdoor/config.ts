import "server-only";

/**
 * Casdoor OIDC/OAuth 2.0 relying-party configuration for the admin CMS.
 * The client secret is server-only: this module must never be imported by a
 * client component. The website uses its own Casdoor application, so the
 * client id and secret have no defaults; only the shared issuer does.
 */
import { isHostedRuntime } from "@/lib/security/runtime";

const DEFAULT_ISSUER = "https://sso.oboya-horticulture.com";

/** Routes live under /api so the locale/admin proxy never intercepts them. */
export const CASDOOR_CALLBACK_PATH = "/api/auth/casdoor/callback";
export const CASDOOR_POST_LOGOUT_PATH = "/admin/login";

function clean(value: string | undefined, fallback = ""): string {
  return value?.trim() || fallback;
}

export type CasdoorConfig = ReturnType<typeof getCasdoorConfig>;

function originOf(value: string): string {
  try {
    return new URL(value).origin;
  } catch {
    return "";
  }
}

/**
 * `origin` (the request origin) is only trusted in local development. Hosted
 * deployments derive every URL from CASDOOR_REDIRECT_URI / NEXT_PUBLIC_SITE_URL.
 */
export function getCasdoorConfig(origin?: string) {
  const issuer = clean(process.env.CASDOOR_ISSUER, DEFAULT_ISSUER).replace(/\/+$/, "");
  const clientId = clean(process.env.CASDOOR_CLIENT_ID);
  const clientSecret = clean(process.env.CASDOOR_CLIENT_SECRET);
  // Server-to-server calls (token, userinfo, get-account, JWKS) can use a
  // separate hostname when the browser-facing Casdoor URL sits behind a
  // Cloudflare challenge that Vercel Functions cannot solve. Leave unset to
  // use the issuer for everything.
  const apiOrigin = clean(process.env.CASDOOR_API_ORIGIN, issuer).replace(/\/+$/, "");
  const siteUrl = clean(process.env.NEXT_PUBLIC_SITE_URL).replace(/\/+$/, "");
  const redirectOverride = clean(process.env.CASDOOR_REDIRECT_URI);
  const baseUrl = isHostedRuntime()
    ? siteUrl || originOf(redirectOverride)
    : clean(origin).replace(/\/+$/, "") || siteUrl;
  const redirectUri = redirectOverride || (baseUrl ? `${baseUrl}${CASDOOR_CALLBACK_PATH}` : "");
  // Casdoor matches Redirect URLs by scheme/host/port/path, and the login page
  // must be registered for the post-logout hop. Keep the default query-free;
  // the signed-out notice is carried by a short-lived first-party cookie.
  const postLogoutUri = clean(
    process.env.CASDOOR_POST_LOGOUT_URI,
    baseUrl ? `${baseUrl}${CASDOOR_POST_LOGOUT_PATH}` : ""
  );

  return {
    issuer,
    clientId,
    clientSecret,
    baseUrl,
    redirectUri,
    postLogoutUri,
    signupUrl: clean(process.env.CASDOOR_SIGNUP_URL),
    authorizeUrl: `${issuer}/login/oauth/authorize`,
    tokenUrl: `${apiOrigin}/api/login/oauth/access_token`,
    userinfoUrl: `${apiOrigin}/api/userinfo`,
    accountUrl: `${apiOrigin}/api/get-account`,
    // Front-channel logout is a browser redirect: keep it on the issuer so
    // the browser can solve any challenge posed by the protected hostname.
    logoutUrl: `${issuer}/api/logout`,
    jwksUrl: `${apiOrigin}/.well-known/jwks`,
  };
}

/**
 * Casdoor sign-in needs the client credentials plus the service role, because
 * sessions are minted through the Supabase admin API. Redirect URLs fall back
 * to the request origin in development, so they are checked per request.
 */
export function isCasdoorConfigured(): boolean {
  const { clientId, clientSecret, redirectUri } = getCasdoorConfig();
  return Boolean(
    clientId &&
      clientSecret &&
      (!isHostedRuntime() || redirectUri) &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}
