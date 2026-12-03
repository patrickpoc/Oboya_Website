import { NextResponse } from "next/server";
import { getCasdoorConfig, isCasdoorConfigured } from "@/lib/auth/casdoor/config";
import {
  buildAuthorizeUrl,
  createCodeVerifier,
  createOAuthState,
  createPkceChallenge,
} from "@/lib/auth/casdoor/pkce";
import { requireCmsSession } from "@/lib/cms/server/require-cms-auth";
import { safeAdminNext } from "@/lib/security/admin-next";

const COOKIE_MAX_AGE_SECONDS = 10 * 60;

function cookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
    path: "/",
    maxAge: COOKIE_MAX_AGE_SECONDS,
  };
}

/**
 * Starts the OAuth 2.0 authorization-code flow with PKCE.
 * `intent=link` requires an active admin session and binds the Casdoor
 * identity to that user instead of signing in as (or creating) another one.
 */
export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const config = getCasdoorConfig(requestUrl.origin);
  // Hosted runtimes use the configured site URL, never the request origin.
  const origin = config.baseUrl || requestUrl.origin;

  if (!isCasdoorConfigured()) {
    return NextResponse.redirect(`${origin}/admin/login?error=casdoor_unavailable`);
  }

  const linking = requestUrl.searchParams.get("intent") === "link";
  const next = safeAdminNext(requestUrl.searchParams.get("next"));
  let linkUserId = "";
  if (linking) {
    const session = await requireCmsSession();
    if (!session.ok) {
      return NextResponse.redirect(
        `${origin}/admin/login?next=${encodeURIComponent("/admin/profile")}`
      );
    }
    linkUserId = session.user.id;
  }

  const state = createOAuthState();
  const nonce = createOAuthState();
  const verifier = createCodeVerifier();
  const secure = origin.startsWith("https:");

  // Set the short-lived flow cookies on the redirect itself so they are
  // guaranteed to reach the browser before the cross-site Casdoor hop.
  const response = NextResponse.redirect(
    buildAuthorizeUrl(config, { state, nonce, codeChallenge: createPkceChallenge(verifier) })
  );
  const options = cookieOptions(secure);
  response.cookies.set("casdoor_oauth_state", state, options);
  response.cookies.set("casdoor_nonce", nonce, options);
  response.cookies.set("casdoor_code_verifier", verifier, options);
  response.cookies.set("casdoor_next", next, options);
  response.cookies.set("casdoor_intent", linking ? "link" : "login", options);
  if (linkUserId) response.cookies.set("casdoor_link_user", linkUserId, options);
  return response;
}
