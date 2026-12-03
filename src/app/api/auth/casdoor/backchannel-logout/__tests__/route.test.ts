import { SignJWT, exportJWK, generateKeyPair, type JWK } from "jose";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const h = vi.hoisted(() => ({
  seen: new Set<string>(),
  revokeCasdoorSessions: vi.fn(),
  forgetCasdoorLogoutToken: vi.fn(),
}));
vi.mock("@/lib/cms/server/casdoor.server", () => ({
  recordCasdoorLogoutToken: async (jti: string) => {
    if (h.seen.has(jti)) return false;
    h.seen.add(jti);
    return true;
  },
  revokeCasdoorSessions: h.revokeCasdoorSessions,
  forgetCasdoorLogoutToken: h.forgetCasdoorLogoutToken,
}));

const EVENT = "http://schemas.openid.net/event/backchannel-logout";
const ISSUER = "https://casdoor.test";
let privateKey: CryptoKey;
let publicJwk: JWK;

beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  publicJwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
});

async function logoutToken(
  overrides: { aud?: string; typ?: string; jti?: string | null; events?: object; iat?: number } = {}
) {
  const jwt = new SignJWT({
    sub: "sub-1",
    events: overrides.events ?? { [EVENT]: {} },
    ...(overrides.jti === null ? {} : { jti: overrides.jti ?? "jti-1" }),
  })
    .setProtectedHeader({ alg: "RS256", kid: "k1", typ: overrides.typ ?? "logout+jwt" })
    .setIssuer(ISSUER)
    .setAudience(overrides.aud ?? "client")
    .setIssuedAt(overrides.iat);
  return jwt.sign(privateKey);
}

function post(token: string, ip = "1.1.1.1") {
  return new Request("http://localhost/api/auth/casdoor/backchannel-logout", {
    method: "POST",
    headers: { "x-real-ip": ip },
    body: new URLSearchParams({ logout_token: token }),
  });
}

describe("POST /api/auth/casdoor/backchannel-logout", () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();
    h.seen.clear();
    const { resetInMemoryRateLimitsForTests } = await import("@/lib/security/rate-limit");
    resetInMemoryRateLimitsForTests();
    process.env.CASDOOR_ISSUER = ISSUER;
    process.env.CASDOOR_CLIENT_ID = "client";
    process.env.CASDOOR_CLIENT_SECRET = "secret";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.test";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    h.revokeCasdoorSessions.mockResolvedValue(true);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ keys: [publicJwk] }), { status: 200 }))
    );
  });

  it("revokes the sessions for a valid logout token", async () => {
    const { POST } = await import("../route");
    const res = await POST(post(await logoutToken()));
    expect(res.status).toBe(200);
    expect(h.revokeCasdoorSessions).toHaveBeenCalledWith("sub-1");
  });

  it("rejects a token for another audience", async () => {
    const { POST } = await import("../route");
    expect((await POST(post(await logoutToken({ aud: "other-app" })))).status).toBe(400);
    expect(h.revokeCasdoorSessions).not.toHaveBeenCalled();
  });

  it("rejects a token whose typ is not logout+jwt", async () => {
    const { POST } = await import("../route");
    expect((await POST(post(await logoutToken({ typ: "JWT" })))).status).toBe(400);
    expect(h.revokeCasdoorSessions).not.toHaveBeenCalled();
  });

  it("rejects a token without the back-channel event or a jti", async () => {
    const { POST } = await import("../route");
    expect((await POST(post(await logoutToken({ events: {} })))).status).toBe(400);
    expect((await POST(post(await logoutToken({ jti: null })))).status).toBe(400);
  });

  it("rejects an old token", async () => {
    const { POST } = await import("../route");
    const old = Math.floor(Date.now() / 1000) - 3600;
    expect((await POST(post(await logoutToken({ iat: old })))).status).toBe(400);
  });

  it("rejects a replayed jti", async () => {
    const { POST } = await import("../route");
    expect((await POST(post(await logoutToken({ jti: "dup" })))).status).toBe(200);
    expect((await POST(post(await logoutToken({ jti: "dup" })))).status).toBe(400);
    expect(h.revokeCasdoorSessions).toHaveBeenCalledTimes(1);
  });

  it("forgets the jti when revocation fails so Casdoor can retry", async () => {
    h.revokeCasdoorSessions.mockRejectedValue(new Error("db down"));
    const { POST } = await import("../route");
    expect((await POST(post(await logoutToken({ jti: "retry" })))).status).toBe(400);
    expect(h.forgetCasdoorLogoutToken).toHaveBeenCalledWith("retry");
  });

  it("has no public GET probe", async () => {
    const mod = await import("../route");
    expect("GET" in mod).toBe(false);
  });
});
