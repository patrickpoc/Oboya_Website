import { beforeEach, describe, expect, it, vi } from "vitest";
import { cronUnauthorized } from "../cron-auth";

const req = (auth?: string) => new Request("http://x", { headers: auth ? { authorization: auth } : {} });

describe("cronUnauthorized", () => {
  beforeEach(() => vi.stubEnv("CRON_SECRET", "s"));
  it("rejects missing or wrong bearer, and a missing secret", async () => {
    expect(cronUnauthorized(req())?.status).toBe(401);
    expect(cronUnauthorized(req("Bearer x"))?.status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect(cronUnauthorized(req("Bearer "))?.status).toBe(401);
  });
  it("accepts the secret", () => {
    expect(cronUnauthorized(req("Bearer s"))).toBeNull();
  });
});
