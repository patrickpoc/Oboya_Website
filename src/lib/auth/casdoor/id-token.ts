import "server-only";

import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import type { CasdoorConfig } from "./config";
import { safeEqual } from "./pkce";

/** Casdoor signs ID and logout tokens with RS256 by default. */
export const CASDOOR_JWT_ALGORITHMS = ["RS256"];

// Module-level cache so key rotation is handled by jose, not re-fetched per request.
const jwksByUrl = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export function casdoorJwks(jwksUrl: string) {
  let jwks = jwksByUrl.get(jwksUrl);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(jwksUrl), { cooldownDuration: 30_000 });
    jwksByUrl.set(jwksUrl, jwks);
  }
  return jwks;
}

/** Verifies signature, issuer, audience, expiry and the nonce from the login cookie. */
export async function verifyCasdoorIdToken(
  config: Pick<CasdoorConfig, "jwksUrl" | "issuer" | "clientId">,
  idToken: string,
  expectedNonce: string | undefined
): Promise<JWTPayload & { sub: string }> {
  const { payload } = await jwtVerify(idToken, casdoorJwks(config.jwksUrl), {
    issuer: config.issuer,
    audience: config.clientId,
    algorithms: CASDOOR_JWT_ALGORITHMS,
  });
  if (!safeEqual(expectedNonce, typeof payload.nonce === "string" ? payload.nonce : undefined)) {
    throw new Error("ID token nonce mismatch");
  }
  if (!payload.sub) throw new Error("ID token is missing sub");
  return payload as JWTPayload & { sub: string };
}
