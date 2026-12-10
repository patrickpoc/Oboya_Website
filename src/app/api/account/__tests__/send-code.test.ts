import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true, isE2EOffline: () => false, getSupabaseEnv: () => ({ url: "u", anonKey: "k" }) }));
const signInWithOtp = vi.fn(async (..._a: unknown[]) => ({ error: null as null | { status: number; message: string } }));
vi.mock("@/lib/supabase/server", () => ({ createStatelessAuthClient: () => ({ auth: { signInWithOtp } }) }));
const fetchMock = vi.fn(async (..._a: unknown[]) => new Response(JSON.stringify({ success: true })));

import { resetAccountRateLimits } from "@/lib/account/api.server";
import { POST } from "../auth/send-code/route";

const req = (body: unknown, origin: string | null = "http://localhost", ip = "1.1.1.1") =>
  new Request("http://localhost/api/account/auth/send-code", {
    method: "POST",
    headers: { "content-type": "application/json", host: "localhost", "x-forwarded-for": ip, ...(origin ? { origin } : {}) },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  resetAccountRateLimits();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
  vi.stubEnv("VERCEL", "1");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("POST /api/account/auth/send-code", () => {
  it("rejects cross-origin", async () => {
    expect((await POST(req({ email: "a@b.co", captchaToken: "t" }, "https://evil.com"))).status).toBe(403);
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it("requires a captcha token on hosted runtime and never calls Supabase without it", async () => {
    const res = await POST(req({ email: "a@b.co" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "captcha" });
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it("forwards the token to Supabase CAPTCHA (no own siteverify) and maps captcha_failed", async () => {
    signInWithOtp.mockResolvedValueOnce({ error: { status: 400, message: "captcha protection: request disallowed (captcha_failed)" } });
    const res = await POST(req({ email: "a@b.co", captchaToken: "bad" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "captcha" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the code server-side with shouldCreateUser and the locale", async () => {
    const res = await POST(req({ email: " A@B.co ", locale: "pt-BR", captchaToken: "t" }));
    expect(res.status).toBe(200);
    expect(signInWithOtp).toHaveBeenCalledWith({ email: "a@b.co", options: { shouldCreateUser: true, data: { locale: "pt-BR" }, captchaToken: "t" } });
  });

  it("answers the same for any Supabase outcome (enumeration-safe)", async () => {
    const ok = await (await POST(req({ email: "a@b.co", captchaToken: "t" }))).json();
    signInWithOtp.mockResolvedValueOnce({ error: { status: 422, message: "Signups not allowed" } });
    const other = await POST(req({ email: "c@d.co", captchaToken: "t" }));
    expect(other.status).toBe(200);
    expect(await other.json()).toEqual(ok);
  });

  it("rate limits per e-mail alone (rotating IPs does not help)", async () => {
    for (let i = 0; i < 5; i++) expect((await POST(req({ email: "a@b.co", captchaToken: "t" }, "http://localhost", `9.9.9.${i}`))).status).toBe(200);
    expect((await POST(req({ email: "a@b.co", captchaToken: "t" }, "http://localhost", "8.8.8.8"))).status).toBe(429);
    expect((await POST(req({ email: "x@b.co", captchaToken: "t" }))).status).toBe(200);
  });

  it("rejects an invalid e-mail", async () => {
    expect((await POST(req({ email: "nope", captchaToken: "t" }))).status).toBe(400);
  });
});
