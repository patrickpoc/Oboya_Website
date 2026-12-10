import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true, getSupabaseEnv: () => ({ url: "u", anonKey: "k" }) }));

/** Records cookies the cookie-bound client sets, like next/headers would. */
const jar = new Map<string, string>();
type Res = { data: { user: unknown; session: unknown }; error: null | { status: number; message: string } };
const signInWithPassword = vi.fn(async (..._a: unknown[]): Promise<Res> => ({ data: { user: null, session: null }, error: { status: 400, message: "Invalid login credentials" } }));
const resetPasswordForEmail = vi.fn(async (..._a: unknown[]) => ({ error: null as null | { status: number } }));
const signOut = vi.fn(async () => ({ error: null }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      signOut,
      resetPasswordForEmail,
      signInWithPassword: async (...a: unknown[]) => {
        const r = await signInWithPassword(...a);
        if (!r.error) jar.set("sb-test-auth-token", "session");
        return r;
      },
    },
  }),
}));
const fetchMock = vi.fn(async (..._a: unknown[]) => new Response(JSON.stringify({ success: true })));
let profile: { status: string } | null = { status: "active" };
vi.mock("@/lib/supabase/admin", () => ({
  isServiceRoleConfigured: () => true,
  createServiceClient: () => ({
    // Shared limiter RPC unavailable in tests: the route falls back to the in-memory limiter.
    rpc: async () => ({ data: null, error: { code: "test" } }),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: profile, error: null }) }) }) }),
  }),
}));

import { resetAccountRateLimits } from "@/lib/account/api.server";
import { POST as signIn } from "../sign-in/route";
import { POST as forgot } from "../forgot-password/route";

const req = (path: string, body: unknown, origin: string | null = "http://localhost") =>
  new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", host: "localhost", ...(origin ? { origin } : {}) },
    body: JSON.stringify(body),
  });
const creds = { email: "admin@oboya.test", password: "pw", captchaToken: "t" };

beforeEach(() => {
  vi.clearAllMocks();
  jar.clear();
  resetAccountRateLimits();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://oboya.test");
  profile = { status: "active" };
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("POST /api/cms/auth/sign-in", () => {
  it("rejects cross-origin", async () => {
    expect((await signIn(req("/x", creds, "https://evil.com"))).status).toBe(403);
  });

  it("requires a captcha token on hosted runtime and never verifies it itself (Supabase CAPTCHA)", async () => {
    const res = await signIn(req("/x", { email: creds.email, password: "pw" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "captcha" });
    expect(signInWithPassword).not.toHaveBeenCalled();
    await signIn(req("/x", creds));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps a GoTrue captcha failure to 400 captcha", async () => {
    signInWithPassword.mockResolvedValueOnce({ data: { user: null, session: null }, error: { status: 400, message: "captcha protection: request disallowed (captcha_failed)" } });
    const res = await signIn(req("/x", creds));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "captcha" });
  });

  it("signs out (local) a non-staff account with the generic 401", async () => {
    profile = null;
    signInWithPassword.mockResolvedValueOnce({ data: { user: { id: "c1", user_metadata: {}, app_metadata: { account_type: "customer" } }, session: {} }, error: null });
    const res = await signIn(req("/x", creds));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "invalid" });
    expect(signOut).toHaveBeenLastCalledWith({ scope: "local" });
    profile = { status: "disabled" };
    signInWithPassword.mockResolvedValueOnce({ data: { user: { id: "c2", user_metadata: {}, app_metadata: {} }, session: {} }, error: null });
    expect((await signIn(req("/x", creds))).status).toBe(401);
  });

  it("accepts app_metadata.account_type staff without a profile row", async () => {
    profile = null;
    signInWithPassword.mockResolvedValueOnce({ data: { user: { id: "s1", user_metadata: {}, app_metadata: { account_type: "staff" } }, session: {} }, error: null });
    expect((await signIn(req("/x", creds))).status).toBe(200);
  });

  it("answers one generic 401 for bad credentials", async () => {
    const res = await signIn(req("/x", creds));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "invalid" });
    expect(jar.size).toBe(0);
  });

  it("sets the session cookie on success and reports must_change_password", async () => {
    signInWithPassword.mockResolvedValueOnce({ data: { user: { id: "u1", user_metadata: {}, app_metadata: { must_change_password: true } }, session: {} }, error: null });
    const res = await signIn(req("/x", creds));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, mustChangePassword: true });
    expect(jar.get("sb-test-auth-token")).toBe("session");
    expect(signInWithPassword).toHaveBeenCalledWith({ email: "admin@oboya.test", password: "pw", options: { captchaToken: "t" } });
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("rate limits per e-mail", async () => {
    for (let i = 0; i < 8; i++) await signIn(req("/x", creds));
    expect((await signIn(req("/x", creds))).status).toBe(429);
  });
});

describe("POST /api/cms/auth/forgot-password", () => {
  it("requires a captcha on hosted runtime", async () => {
    expect((await forgot(req("/x", { email: creds.email }))).status).toBe(400);
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("is enumeration-safe and redirects to the admin reset page", async () => {
    const a = await forgot(req("/x", { email: creds.email, captchaToken: "t" }));
    resetPasswordForEmail.mockRejectedValueOnce(new Error("boom"));
    const b = await forgot(req("/x", { email: "nobody@oboya.test", captchaToken: "t" }));
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(await a.json()).toEqual(await b.json());
    expect(resetPasswordForEmail).toHaveBeenCalledWith(creds.email, { redirectTo: "https://oboya.test/admin/reset-password", captchaToken: "t" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never builds redirectTo from the Host header on hosting", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    expect((await forgot(req("/x", { email: creds.email, captchaToken: "t" }))).status).toBe(503);
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("rate limits per e-mail", async () => {
    for (let i = 0; i < 3; i++) await forgot(req("/x", { email: creds.email, captchaToken: "t" }));
    expect((await forgot(req("/x", { email: creds.email, captchaToken: "t" }))).status).toBe(429);
  });
});
