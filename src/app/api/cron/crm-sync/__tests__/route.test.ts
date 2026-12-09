import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const configured = vi.fn(() => true);
const sync = vi.fn(async (_o?: unknown) => ({ processed: 2, sent: 1, retried: 1, failed: 0 }));
vi.mock("@/lib/crm/forward.server", () => ({
  isCrmForwardingConfigured: () => configured(),
  syncPendingCrmBatch: (o: unknown) => sync(o),
}));

const ordersOn = vi.fn(() => false);
const syncOrders = vi.fn(async (_n?: unknown) => ({ processed: 1, sent: 1, retried: 0, failed: 0 }));
vi.mock("@/lib/crm/order-status.server", () => ({
  isOrderStatusSyncConfigured: () => ordersOn(),
  syncPendingOrderStatusBatch: (n: unknown) => syncOrders(n),
}));

const call = async (auth?: string) => {
  const { GET } = await import("../route");
  return GET(new Request("http://x/api/cron/crm-sync", { headers: auth ? { authorization: auth } : {} }));
};

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "c");
  configured.mockReturnValue(true);
  sync.mockClear();
  syncOrders.mockClear();
  ordersOn.mockReturnValue(false);
});

describe("GET /api/cron/crm-sync", () => {
  it("401 without or with wrong bearer", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer nope")).status).toBe(401);
    expect(sync).not.toHaveBeenCalled();
  });
  it("disabled when not configured", async () => {
    configured.mockReturnValue(false);
    expect(await (await call("Bearer c")).json()).toEqual({ ok: true, disabled: true });
    expect(sync).not.toHaveBeenCalled();
  });
  it("runs a batch", async () => {
    const res = await call("Bearer c");
    expect(await res.json()).toEqual({ ok: true, processed: 2, sent: 1, retried: 1, failed: 0 });
    expect(sync).toHaveBeenCalledWith({ limit: 25, maxAttempts: 8 });
  });
});

import { isValidBearer } from "@/lib/crm/bearer";
describe("isValidBearer", () => {
  it("compares exact bearer only", () => {
    expect(isValidBearer("Bearer c", "c")).toBe(true);
    expect(isValidBearer("Bearer cc", "c")).toBe(false);
    expect(isValidBearer(null, "c")).toBe(false);
    expect(isValidBearer("Bearer ", undefined)).toBe(false);
  });
  it("also retries pending order statuses when configured", async () => {
    ordersOn.mockReturnValue(true);
    const body = await (await call("Bearer c")).json();
    expect(body.orders).toEqual({ processed: 1, sent: 1, retried: 0, failed: 0 });
    expect(syncOrders).toHaveBeenCalledWith(25);
  });
  it("runs only the order batch when leads are off", async () => {
    configured.mockReturnValue(false);
    ordersOn.mockReturnValue(true);
    expect((await call("Bearer c")).status).toBe(200);
    expect(sync).not.toHaveBeenCalled();
    expect(syncOrders).toHaveBeenCalled();
  });
});
