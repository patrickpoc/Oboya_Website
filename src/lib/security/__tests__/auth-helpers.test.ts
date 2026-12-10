import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
let serviceConfigured = true;
const rpc = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({
  isServiceRoleConfigured: () => serviceConfigured,
  createServiceClient: () => ({ rpc }),
}));

import { resetAccountRateLimits } from "@/lib/account/api.server";
import { authRateLimitKey, authRateLimited } from "../auth-rate-limit.server";
import { captchaTokenFor, isCaptchaError } from "../auth-captcha.server";
import { publicSiteOrigin } from "../site-origin";

beforeEach(() => {
  rpc.mockReset();
  serviceConfigured = true;
  resetAccountRateLimits();
});
afterEach(() => vi.unstubAllEnvs());

describe("authRateLimited (shared DB limiter)", () => {
  it("calls bump_rate_limit with a hashed key and honours its answer", async () => {
    rpc.mockResolvedValueOnce({ data: true, error: null });
    expect(await authRateLimited("send-code-email", "A@b.co", 5, 600_000)).toBe(false);
    const [fn, args] = rpc.mock.calls[0];
    expect(fn).toBe("bump_rate_limit");
    expect(args).toEqual({ p_key: authRateLimitKey("send-code-email", "a@b.co"), p_window_seconds: 600, p_max: 5 });
    expect(args.p_key).not.toContain("a@b.co");
    rpc.mockResolvedValueOnce({ data: false, error: null });
    expect(await authRateLimited("send-code-email", "a@b.co", 5, 600_000)).toBe(true);
  });

  it("falls back to the memory limiter on RPC error or without service role", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42883" } });
    expect(await authRateLimited("b", "k", 1, 60_000)).toBe(false);
    expect(await authRateLimited("b", "k", 1, 60_000)).toBe(true);
    serviceConfigured = false;
    expect(await authRateLimited("c", "k", 1, 60_000)).toBe(false);
    expect(await authRateLimited("c", "k", 1, 60_000)).toBe(true);
  });
});

describe("captcha helpers", () => {
  it("requires a token only on hosted runtime", () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("VERCEL_ENV", "");
    expect(captchaTokenFor(undefined)).toEqual({ ok: true, token: undefined });
    vi.stubEnv("VERCEL", "1");
    expect(captchaTokenFor(undefined)).toEqual({ ok: false });
    expect(captchaTokenFor("t")).toEqual({ ok: true, token: "t" });
  });
  it("detects GoTrue captcha errors", () => {
    expect(isCaptchaError({ code: "captcha_failed" })).toBe(true);
    expect(isCaptchaError({ message: "captcha protection: request disallowed" })).toBe(true);
    expect(isCaptchaError({ status: 400, message: "Invalid login credentials" })).toBe(false);
    expect(isCaptchaError(null)).toBe(false);
  });
});

describe("publicSiteOrigin", () => {
  const req = new Request("https://attacker.example/api/x");
  it("uses NEXT_PUBLIC_SITE_URL, never the request host on hosting", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://oboya.com/");
    vi.stubEnv("VERCEL", "1");
    expect(publicSiteOrigin(req)).toBe("https://oboya.com");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    expect(publicSiteOrigin(req)).toBeNull();
  });
  it("falls back to the request origin off-hosting", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("VERCEL_ENV", "");
    expect(publicSiteOrigin(new Request("http://localhost:3001/x"))).toBe("http://localhost:3001");
  });
});
