import { decodeProtectedHeader, jwtVerify } from "jose";
import { NextResponse } from "next/server";
import { getCasdoorConfig, isCasdoorConfigured } from "@/lib/auth/casdoor/config";
import { CASDOOR_JWT_ALGORITHMS, casdoorJwks } from "@/lib/auth/casdoor/id-token";
import {
  forgetCasdoorLogoutToken,
  recordCasdoorLogoutToken,
  revokeCasdoorSessions,
} from "@/lib/cms/server/casdoor.server";
import { clientIpFromRequest } from "@/lib/security/client-ip";
import { checkInMemoryRateLimit } from "@/lib/security/rate-limit";

const BACKCHANNEL_EVENT = "http://schemas.openid.net/event/backchannel-logout";
const MAX_TOKEN_AGE = "2m";
const REPLAY_WINDOW_MS = 10 * 60 * 1000;

/**
 * OIDC Back-Channel Logout 1.0 receiver. Casdoor POSTs a signed `logout_token`
 * here; after verification (signature, issuer, audience, `typ`, age, `jti`
 * replay) every Supabase session of the linked admin user is deleted.
 *
 * Register as "Backchannel logout URL" on the Casdoor application:
 *   https://<site>/api/auth/casdoor/backchannel-logout
 */
export async function POST(request: Request) {
  if (!isCasdoorConfigured()) return new NextResponse(null, { status: 503 });

  const limited = checkInMemoryRateLimit(`casdoor-backchannel:${clientIpFromRequest(request)}`, {
    max: 30,
    windowMs: 60_000,
  });
  if (!limited.ok) {
    return new NextResponse(null, {
      status: 429,
      headers: { "Retry-After": String(limited.retryAfterSeconds) },
    });
  }

  let logoutToken: string | null = null;
  try {
    const form = await request.formData();
    const value = form.get("logout_token");
    logoutToken = typeof value === "string" ? value : null;
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  if (!logoutToken) return new NextResponse(null, { status: 400 });

  const config = getCasdoorConfig();
  let jti = "";
  try {
    // `typ` is optional, but a present, wrong value (e.g. an ID token) is rejected.
    const { typ } = decodeProtectedHeader(logoutToken);
    if (typ !== undefined && typ.toLowerCase().replace(/^application\//, "") !== "logout+jwt") {
      throw new Error("Unexpected token type");
    }
    const { payload } = await jwtVerify(logoutToken, casdoorJwks(config.jwksUrl), {
      issuer: config.issuer,
      audience: config.clientId,
      algorithms: CASDOOR_JWT_ALGORITHMS,
      maxTokenAge: MAX_TOKEN_AGE,
    });

    const events = payload.events as Record<string, unknown> | undefined;
    if (!events || !(BACKCHANNEL_EVENT in events)) {
      throw new Error("Token is not a back-channel logout token");
    }
    // A logout token must not carry a nonce (that distinguishes it from an ID token).
    if (payload.nonce) throw new Error("Unexpected nonce in logout token");
    if (!payload.sub) throw new Error("Logout token is missing sub");
    if (!payload.jti) throw new Error("Logout token is missing jti");

    jti = payload.jti;
    if (!(await recordCasdoorLogoutToken(jti, new Date(Date.now() + REPLAY_WINDOW_MS)))) {
      throw new Error("Logout token was already used");
    }
    try {
      await revokeCasdoorSessions(payload.sub);
    } catch (error) {
      // Let Casdoor retry the same token.
      await forgetCasdoorLogoutToken(jti);
      throw error;
    }
  } catch (error) {
    console.error("Casdoor back-channel logout rejected:", error);
    return new NextResponse(null, { status: 400 });
  }

  return new NextResponse(null, { status: 200, headers: { "Cache-Control": "no-store" } });
}
