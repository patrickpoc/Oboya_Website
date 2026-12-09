import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getCasdoorConfig, isCasdoorConfigured } from "@/lib/auth/casdoor/config";
import { verifyCasdoorIdToken } from "@/lib/auth/casdoor/id-token";
import { safeEqual } from "@/lib/auth/casdoor/pkce";
import type { CasdoorPolicyCode } from "@/lib/auth/casdoor/policy";
import { fetchCasdoorProfile, type CasdoorProfile } from "@/lib/auth/casdoor/profile";
import {
  CasdoorLinkError,
  provisionCasdoorSession,
  requestCasdoorLink,
} from "@/lib/cms/server/casdoor.server";
import { isCustomerEmail } from "@/lib/cms/server/account-identity.server";
import { safeAdminNext } from "@/lib/security/admin-next";
import { clientIpFromRequest } from "@/lib/security/client-ip";
import { checkInMemoryRateLimit } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";

const OAUTH_COOKIES = [
  "casdoor_oauth_state",
  "casdoor_nonce",
  "casdoor_code_verifier",
  "casdoor_next",
  "casdoor_intent",
  "casdoor_link_user",
] as const;
const ID_TOKEN_COOKIE = "casdoor_id_token";
const TOKEN_TIMEOUT_MS = 8_000;

const POLICY_ERRORS: Record<CasdoorPolicyCode, string> = {
  email_domain: "casdoor_domain_not_allowed",
  account_type: "casdoor_account_type_not_allowed",
  organization: "casdoor_organization_not_allowed",
};

/** Error codes shown on /admin/login or /admin/profile (see admin.casdoor.errors). */
const LINK_ERRORS: Partial<Record<CasdoorLinkError["code"], string>> = {
  pending: "casdoor_pending",
  rejected: "casdoor_rejected",
  inactive: "casdoor_inactive",
  link_required: "casdoor_link_required",
  email_unverified: "casdoor_email_unverified",
  conflict: "casdoor_conflict",
  already_linked: "casdoor_already_linked",
};

type TokenResponse = {
  access_token?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
};

function clearFlowCookies(response: NextResponse, secure: boolean) {
  for (const name of OAUTH_COOKIES) {
    response.cookies.set(name, "", {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: 0,
    });
  }
  return response;
}

/** Kept for RP-initiated logout (id_token_hint), never used for authorization. */
function setIdTokenCookie(response: NextResponse, idToken: string | undefined, secure: boolean) {
  if (!idToken) return response;
  response.cookies.set(ID_TOKEN_COOKIE, idToken, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 60 * 60 * 24,
  });
  return response;
}

function tokenHeaders(authorization?: string): Record<string, string> {
  return authorization
    ? { "Content-Type": "application/x-www-form-urlencoded", Authorization: authorization }
    : { "Content-Type": "application/x-www-form-urlencoded" };
}

function redactTokenError(text: string): string {
  const redacted = text.replace(
    /(client_secret|access_token|id_token|refresh_token|code)=([^&\s"']+)/gi,
    "$1=[redacted]"
  );
  return redacted.length > 600 ? `${redacted.slice(0, 600)}…` : redacted;
}

async function exchangeCode(
  tokenUrl: string,
  params: {
    code: string;
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    codeVerifier: string;
  }
): Promise<TokenResponse> {
  const fields = {
    grant_type: "authorization_code",
    client_id: params.clientId,
    code: params.code,
    redirect_uri: params.redirectUri,
    code_verifier: params.codeVerifier,
  };
  const basic = Buffer.from(`${params.clientId}:${params.clientSecret}`).toString("base64");
  // Casdoor accepts PKCE without a client secret. Try that first: a wrong or
  // stale CASDOOR_CLIENT_SECRET must not break an otherwise valid PKCE flow.
  // Keep the secret-based variants for older Casdoor deployments.
  const attempts = [
    { label: "pkce", headers: tokenHeaders(), body: new URLSearchParams(fields) },
    {
      label: "client_secret_post",
      headers: tokenHeaders(),
      body: new URLSearchParams({ ...fields, client_secret: params.clientSecret }),
    },
    {
      label: "client_secret_basic",
      headers: tokenHeaders(`Basic ${basic}`),
      body: new URLSearchParams(fields),
    },
  ];

  const failures: string[] = [];
  for (const attempt of attempts) {
    let response: Response;
    try {
      response = await fetch(tokenUrl, {
        method: "POST",
        headers: attempt.headers,
        body: attempt.body,
        cache: "no-store",
        signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
      });
    } catch (error) {
      // Network/DNS/TLS/timeout: another auth style cannot help, fail fast.
      failures.push(`${attempt.label}: ${error instanceof Error ? error.message : "network error"}`);
      break;
    }
    if (response.ok) {
      try {
        return (await response.json()) as TokenResponse;
      } catch {
        throw new Error("Casdoor token response was not valid JSON");
      }
    }
    const detail = redactTokenError(await response.text());
    failures.push(`${attempt.label}: ${response.status}${detail ? ` ${detail}` : ""}`);
    // Only 400/401 mean a client-auth mismatch worth retrying; a 403 is
    // usually a Cloudflare challenge (see CASDOOR_API_ORIGIN) and 5xx is down.
    if (response.status !== 400 && response.status !== 401) break;
  }
  throw new Error(`Casdoor token exchange failed: ${failures.join(" | ")}`);
}

/**
 * Casdoor redirects here with an authorization code. In login mode we map the
 * OIDC profile to an admin user and open a normal Supabase session once a super
 * admin has approved the identity; in link mode we attach the identity to the
 * signed-in user without creating or switching accounts.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const config = getCasdoorConfig(url.origin);
  // Hosted runtimes use the configured site URL, never the request origin.
  const origin = config.baseUrl || url.origin;
  const secure = origin.startsWith("https:");

  const cookieStore = await cookies();
  const linking = cookieStore.get("casdoor_intent")?.value === "link";
  const page = linking ? "/admin/profile" : "/admin/login";
  const fail = (reason: string) =>
    clearFlowCookies(
      NextResponse.redirect(`${origin}${page}?error=${encodeURIComponent(reason)}`),
      secure
    );

  if (!isCasdoorConfigured()) return fail("casdoor_unavailable");
  const limited = checkInMemoryRateLimit(`casdoor-callback:${clientIpFromRequest(request)}`, {
    max: 20,
    windowMs: 10 * 60 * 1000,
  });
  if (!limited.ok) return fail("casdoor_failed");
  if (url.searchParams.get("error")) return fail("casdoor_denied");
  const code = url.searchParams.get("code");
  if (!code) return fail("casdoor_oauth_state");

  // RFC 9207: Casdoor appends `iss`; reject a response from a different issuer.
  const issuerParam = url.searchParams.get("iss");
  if (issuerParam && issuerParam.replace(/\/+$/, "") !== config.issuer) {
    return fail("casdoor_oauth_state");
  }

  const state = cookieStore.get("casdoor_oauth_state")?.value;
  const verifier = cookieStore.get("casdoor_code_verifier")?.value;
  const nonce = cookieStore.get("casdoor_nonce")?.value;
  const next = cookieStore.get("casdoor_next")?.value ?? null;
  const linkUserId = cookieStore.get("casdoor_link_user")?.value;
  if (!safeEqual(state, url.searchParams.get("state")) || !verifier) {
    return fail("casdoor_oauth_state");
  }
  if (linking && !linkUserId) return fail("casdoor_oauth_session");

  let tokens: TokenResponse;
  try {
    tokens = await exchangeCode(config.tokenUrl, {
      code,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      redirectUri: config.redirectUri,
      codeVerifier: verifier,
    });
    if (!tokens.access_token) {
      throw new Error(tokens.error_description || tokens.error || "no access token");
    }
  } catch (error) {
    console.error("Casdoor token exchange failed:", error);
    return fail("casdoor_oauth_token");
  }

  let profile: CasdoorProfile;
  try {
    if (!tokens.id_token) throw new Error("Casdoor returned no ID token");
    const claims = await verifyCasdoorIdToken(config, tokens.id_token, nonce);
    profile = await fetchCasdoorProfile(config, tokens.access_token, claims);
  } catch (error) {
    console.error("Casdoor profile fetch failed:", error);
    return fail("casdoor_oauth_profile");
  }

  const supabase = await createClient();

  if (linking) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user || user.id !== linkUserId) return fail("casdoor_oauth_session");

    try {
      if (await isCustomerEmail(profile.email)) return fail("customer_account");
      await requestCasdoorLink(profile, user.id);
    } catch (error) {
      if (error instanceof CasdoorLinkError) {
        if (error.code === "pending") {
          return setIdTokenCookie(
            clearFlowCookies(NextResponse.redirect(`${origin}/admin/profile?casdoor=pending`), secure),
            tokens.id_token,
            secure
          );
        }
        if (error.code === "policy" && error.policyCode) return fail(POLICY_ERRORS[error.policyCode]);
        const mapped = LINK_ERRORS[error.code];
        if (mapped) return fail(mapped);
      }
      console.error("Casdoor link failed:", error);
      return fail("casdoor_failed");
    }

    return setIdTokenCookie(
      clearFlowCookies(NextResponse.redirect(`${origin}/admin/profile?casdoor=linked`), secure),
      tokens.id_token,
      secure
    );
  }

  // Customers and staff stay separate: a customer e-mail never gets an admin session.
  try {
    if (await isCustomerEmail(profile.email)) {
      await supabase.auth.signOut({ scope: "local" });
      return fail("customer_account");
    }
  } catch (error) {
    console.error("Casdoor identity check failed:", error);
    await supabase.auth.signOut({ scope: "local" });
    return fail("casdoor_failed");
  }

  let seed;
  try {
    seed = await provisionCasdoorSession(profile, Date.now());
  } catch (error) {
    // A rejected or unapproved Casdoor identity must never keep a Supabase
    // session, even if somebody was signed in before starting the flow.
    await supabase.auth.signOut({ scope: "local" });
    if (error instanceof CasdoorLinkError) {
      if (error.code === "policy" && error.policyCode) return fail(POLICY_ERRORS[error.policyCode]);
      const mapped = LINK_ERRORS[error.code];
      if (mapped) return fail(mapped);
    }
    console.error("Casdoor session provisioning failed:", error);
    return fail("casdoor_failed");
  }

  // Never carry a previous admin identity into the newly created session.
  await supabase.auth.signOut({ scope: "local" });
  const { error: verifyError } = await supabase.auth.verifyOtp({
    email: seed.email,
    token: seed.otp,
    type: "email",
  });
  if (verifyError) {
    console.error("Supabase session exchange failed:", verifyError.message);
    return fail("casdoor_failed");
  }

  return setIdTokenCookie(
    clearFlowCookies(NextResponse.redirect(`${origin}${safeAdminNext(next)}`), secure),
    tokens.id_token,
    secure
  );
}
