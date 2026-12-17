import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const reconcile = vi.fn();
vi.mock("@/lib/shop/payments/reconcile.server", () => ({ reconcilePayments: () => reconcile() }));

import { GET } from "../route";

const req = (auth?: string) => new Request("http://x/api/cron/payments-reconcile", { headers: auth ? { authorization: auth } : {} });

describe("GET /api/cron/payments-reconcile", () => {
  beforeEach(() => {
    process.env.CRON_SECRET = "s3cret";
    reconcile.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    delete process.env.CRON_SECRET;
    vi.restoreAllMocks();
  });

  it("rejects a missing or wrong secret without reconciling", async () => {
    expect((await GET(req())).status).toBe(401);
    expect((await GET(req("Bearer nope"))).status).toBe(401);
    expect(reconcile).not.toHaveBeenCalled();
  });

  it("returns the totals", async () => {
    reconcile.mockResolvedValue({ expired: 1, recovered: 2, checked: 3, errors: 0 });
    const res = await GET(req("Bearer s3cret"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, expired: 1, recovered: 2, checked: 3, errors: 0 });
  });

  it("answers 500 when the run throws", async () => {
    reconcile.mockRejectedValue(new Error("boom"));
    expect((await GET(req("Bearer s3cret"))).status).toBe(500);
  });
});
