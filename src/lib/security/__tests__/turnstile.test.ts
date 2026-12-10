import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const answer = (body: Record<string, unknown>) => fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body)));

describe("verifyTurnstile without a secret", () => {
  it("passes locally and fails closed on a hosted runtime", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("VERCEL_ENV", "");
    const { verifyTurnstile } = await import("../turnstile.server");
    expect(await verifyTurnstile(undefined, undefined, "rfq")).toBe(true);
    vi.stubEnv("VERCEL", "1");
    expect(await verifyTurnstile("token", undefined, "rfq")).toBe(false);
  });
});

describe("verifyTurnstile hostname + action", () => {
  beforeEach(() => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://oboya.com");
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_URL", "");
    vi.stubEnv("VERCEL_BRANCH_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
  });

  it("accepts our host (+www) with the expected action", async () => {
    const { verifyTurnstile } = await import("../turnstile.server");
    answer({ success: true, hostname: "oboya.com", action: "rfq" });
    expect(await verifyTurnstile("t", "1.1.1.1", "rfq")).toBe(true);
    answer({ success: true, hostname: "www.oboya.com", action: "rfq" });
    expect(await verifyTurnstile("t", "1.1.1.1", "rfq")).toBe(true);
  });

  it("rejects a foreign hostname, localhost on hosting, a wrong action or failure", async () => {
    const { verifyTurnstile } = await import("../turnstile.server");
    answer({ success: true, hostname: "evil.com", action: "rfq" });
    expect(await verifyTurnstile("t", undefined, "rfq")).toBe(false);
    answer({ success: true, hostname: "localhost", action: "rfq" });
    expect(await verifyTurnstile("t", undefined, "rfq")).toBe(false);
    answer({ success: true, hostname: "oboya.com", action: "send-code" });
    expect(await verifyTurnstile("t", undefined, "rfq")).toBe(false);
    answer({ success: false, hostname: "oboya.com", action: "rfq" });
    expect(await verifyTurnstile("t", undefined, "rfq")).toBe(false);
  });

  it("accepts localhost off-hosting", async () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("VERCEL_ENV", "");
    const { verifyTurnstile } = await import("../turnstile.server");
    answer({ success: true, hostname: "localhost", action: "rfq" });
    expect(await verifyTurnstile("t", undefined, "rfq")).toBe(true);
  });
});
