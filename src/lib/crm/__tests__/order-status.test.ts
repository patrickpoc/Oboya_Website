import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));

const h = vi.hoisted(() => ({
  order: null as Record<string, unknown> | null,
  updates: [] as { patch: Record<string, unknown>; filters: [string, unknown][] }[],
}));

function table(name: string) {
  const state = { patch: null as Record<string, unknown> | null, filters: [] as [string, unknown][] };
  const chain: Record<string, unknown> = {};
  const self = () => chain;
  chain.select = self;
  chain.order = self;
  chain.limit = self;
  chain.update = (patch: Record<string, unknown>) => { state.patch = patch; return chain; };
  chain.eq = (c: string, v: unknown) => {
    state.filters.push([c, v]);
    if (state.patch && c === "current_quote_version") h.updates.push({ patch: state.patch, filters: state.filters });
    return chain;
  };
  chain.maybeSingle = async () => ({
    data: name === "customer_orders" ? h.order
      : name === "customer_order_events" ? { id: "evt-1", created_at: "2026-12-09T10:00:00Z" }
      : { crm_account_id: "acc-9" },
    error: null,
  });
  return chain;
}
vi.mock("@/lib/supabase/admin", () => ({
  isServiceRoleConfigured: () => true,
  createServiceClient: () => ({ from: (n: string) => table(n) }),
}));

const SECRET = "s".repeat(40);
const row = { id: "o1", reference: "RFQ-1", status: "quoted", current_quote_version: 2, submission_id: "s1", company_id: "c1", updated_at: "2026-12-09T10:00:00Z", crm_status_sync_attempts: 0 };

beforeEach(() => {
  h.updates.length = 0;
  h.order = { ...row };
  vi.stubEnv("CRM_ORDERS_SECRET", SECRET);
  vi.stubEnv("CRM_ORDER_STATUS_URL", "https://crm.example.com/orders/status");
});
afterEach(() => vi.unstubAllEnvs());

describe("order status contract", () => {
  it("serialises with a fixed key order and builds the idempotency key from order + event", async () => {
    const { buildOrderStatusBody, orderStatusIdempotencyKey } = await import("../order-status.server");
    const body = buildOrderStatusBody({
      event: "order.status_changed", eventId: "e", orderId: "o", reference: "R", status: "quoted",
      quoteVersion: 1, submissionId: null, crmAccountId: null, occurredAt: "t",
    });
    expect(Object.keys(JSON.parse(body))).toEqual(["event", "eventId", "orderId", "reference", "status", "quoteVersion", "submissionId", "crmAccountId", "occurredAt"]);
    expect(orderStatusIdempotencyKey("o", "e")).toBe("o:e");
  });
});

describe("order secret", () => {
  it("falls back to INBOUND_LEADS_SECRET only outside production", async () => {
    vi.stubEnv("CRM_ORDERS_SECRET", "");
    vi.stubEnv("INBOUND_LEADS_SECRET", SECRET);
    vi.stubEnv("NODE_ENV", "development");
    vi.resetModules();
    expect((await import("../order-status.server")).isOrderStatusSyncConfigured()).toBe(true);
    vi.stubEnv("NODE_ENV", "production");
    vi.resetModules();
    expect((await import("../order-status.server")).isOrderStatusSyncConfigured()).toBe(false);
  });
});

describe("forwardOrderStatus", () => {
  it("marks skipped and never calls the CRM when the URL is unset", async () => {
    vi.stubEnv("CRM_ORDER_STATUS_URL", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { forwardOrderStatus } = await import("../order-status.server");
    expect(await forwardOrderStatus("o1")).toBe("skipped");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(h.updates[0].patch).toMatchObject({ crm_status_sync_status: "skipped" });
  });

  it("sends a signed POST with idempotency key and records sent", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const { forwardOrderStatus } = await import("../order-status.server");
    expect(await forwardOrderStatus("o1")).toBe("sent");
    const [, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers["Idempotency-Key"]).toBe("o1:evt-1");
    expect(headers["X-Oboya-Signature"]).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
    expect(JSON.parse(init.body as string)).toMatchObject({ status: "quoted", crmAccountId: "acc-9", quoteVersion: 2 });
    // The write is pinned to the status/version that was sent, so a newer transition is never overwritten.
    expect(h.updates[0].filters).toEqual(expect.arrayContaining([["status", "quoted"], ["current_quote_version", 2]]));
    expect(h.updates[0].patch).toMatchObject({ crm_status_sync_status: "sent" });
  });

  it("keeps pending on transient errors and fails on 4xx", async () => {
    const { forwardOrderStatus } = await import("../order-status.server");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
    expect(await forwardOrderStatus("o1")).toBe("retry");
    expect(h.updates.at(-1)?.patch).toMatchObject({ crm_status_sync_status: "pending", crm_status_sync_attempts: 1 });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 400 })));
    expect(await forwardOrderStatus("o1")).toBe("failed");
    expect(h.updates.at(-1)?.patch).toMatchObject({ crm_status_sync_status: "failed", crm_status_sync_last_error: "http_400" });
  });
});
