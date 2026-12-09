import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

afterEach(() => vi.unstubAllEnvs());

describe("verifyTurnstile without a secret", () => {
  it("passes locally and fails closed on a hosted runtime", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("VERCEL_ENV", "");
    const { verifyTurnstile } = await import("../turnstile.server");
    expect(await verifyTurnstile(undefined)).toBe(true);
    vi.stubEnv("VERCEL", "1");
    expect(await verifyTurnstile("token")).toBe(false);
  });
});
