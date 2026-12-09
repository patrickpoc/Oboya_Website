import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true, getSupabaseEnv: () => ({ url: "u", anonKey: "k" }) }));

/** Chainable query builder: every filter returns itself; awaiting resolves with the table's canned rows. */
type Rows = Record<string, unknown>[];
let tables: Record<string, Rows> = {};
const calls: Array<{ table: string; op: string; args: unknown[] }> = [];
function builder(table: string) {
  const b: Record<string, unknown> = {};
  const chain = (op: string) => (...args: unknown[]) => {
    calls.push({ table, op, args });
    return b;
  };
  for (const k of ["select", "eq", "neq", "is", "in", "or", "ilike", "gte", "order", "limit", "insert", "update"]) b[k] = chain(k);
  b.maybeSingle = async () => ({ data: tables[table]?.[0] ?? null, error: null });
  b.single = async () => ({ data: tables[table]?.[0] ?? null, error: tables[table]?.[0] ? null : { message: "no row" } });
  b.then = (resolve: (v: unknown) => void) => resolve({ data: tables[table] ?? [], error: null });
  return b;
}
type RpcResult = { data: { status: string; updated_at: string } | null; error: null | { message: string } };
const userRpc = vi.fn(async (..._a: unknown[]): Promise<RpcResult> => ({ data: { status: "accepted", updated_at: "2026-12-09T10:00:00Z" }, error: null }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: builder, rpc: userRpc }) }));

const createSignedUrl = vi.fn(async () => ({ data: { signedUrl: "https://signed.example/doc.pdf?token=x" }, error: null }));
const adminRpc = vi.fn(async () => ({ data: 1, error: null }));
vi.mock("@/lib/supabase/admin", () => ({
  isServiceRoleConfigured: () => true,
  createServiceClient: () => ({ storage: { from: () => ({ createSignedUrl }) }, rpc: adminRpc, from: builder }),
}));

const enqueueEmail = vi.fn(async () => ({ ok: true, queued: true }));
vi.mock("@/lib/email/enqueue.server", () => ({ enqueueEmail: (...a: unknown[]) => enqueueEmail(...(a as [])) }));

const readProducts = vi.fn(async () => [
  { id: "SKU-1", sku: "SKU-1", status: "published", deletedAt: null, moq: 10, availability: { BR: true }, colorVariants: [] },
  { id: "SKU-GONE", sku: "SKU-GONE", status: "draft", deletedAt: null, moq: 1, availability: { BR: true }, colorVariants: [] },
]);
vi.mock("@/lib/cms/server/products.server", () => ({ readProducts: () => readProducts() }));

let customer: unknown;
vi.mock("@/lib/account/dal.server", () => ({ requireCustomerApi: async () => customer }));

import { resetAccountRateLimits } from "@/lib/account/api.server";
import { POST as transition } from "../orders/[id]/transition/route";
import { POST as postMessage, PATCH as markRead } from "../orders/[id]/messages/route";
import { GET as document } from "../orders/[id]/documents/[versionId]/route";
import { POST as reorder } from "../orders/[id]/reorder/route";
import { GET as historyDetail } from "../history/[submissionId]/route";
import { POST as relink } from "../history/relink/route";

const ORDER = "11111111-1111-4111-8111-111111111111";
const VERSION = "22222222-2222-4222-8222-222222222222";
const SUB = "33333333-3333-4333-8333-333333333333";
const COMPANY = "44444444-4444-4444-8444-444444444444";
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const docCtx = (id: string, versionId: string) => ({ params: Promise.resolve({ id, versionId }) });

const req = (path: string, body?: unknown, method = "POST", origin: string | null = "http://localhost") =>
  new Request(`http://localhost${path}`, {
    method,
    headers: { "content-type": "application/json", host: "localhost", "x-real-ip": "203.0.113.9", ...(origin ? { origin } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  resetAccountRateLimits();
  calls.length = 0;
  customer = { ok: true, user: { id: "u1", email: "buyer@acme.test" }, profile: { countryCode: "BR", locale: "pt-BR" } };
  process.env.CUSTOMER_NOTIFY_STAFF_EMAIL = "sales@oboya.test";
  tables = {
    customer_orders: [{ id: ORDER, reference: "OBOYA-BR-128", status: "quoted", company_id: COMPANY, country_code: "BR", quote_valid_until: null, current_quote_version: 1, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" }],
    customer_order_items: [{ id: "i1", position: 0, sku: "SKU-1", name: "Pot", quantity: 3, unit: null, unit_price: null, currency: null, meta: { productId: "SKU-1" } },
      { id: "i2", position: 1, sku: "SKU-GONE", name: "Old", quantity: 5, meta: {} }],
    customer_quote_versions: [{ id: VERSION, document_path: `company/${COMPANY}/orders/${ORDER}/v1.pdf` }],
    customer_order_events: [], customer_order_messages: [],
    company_members: [{ role: "buyer" }],
    customer_submission_links: [],
    cms_form_submissions: [],
  };
});

describe("POST /api/account/orders/[id]/transition", () => {
  it("rejects cross-origin, bad bodies and unauthenticated callers (S9)", async () => {
    expect((await transition(req("/x", { action: "accept", consent: true }, "POST", "https://evil.test"), ctx(ORDER))).status).toBe(403);
    expect((await transition(req("/x", { action: "nope" }), ctx(ORDER))).status).toBe(400);
    customer = { ok: false, status: 401, error: "auth_required" };
    expect((await transition(req("/x", { action: "accept", consent: true }), ctx(ORDER))).status).toBe(401);
    expect(userRpc).not.toHaveBeenCalled();
  });
  it("requires consent for accept and a message for request_revision", async () => {
    expect(await (await transition(req("/x", { action: "accept" }), ctx(ORDER))).json()).toMatchObject({ error: "consentRequired" });
    expect(await (await transition(req("/x", { action: "request_revision" }), ctx(ORDER))).json()).toMatchObject({ error: "messageRequired" });
    expect(userRpc).not.toHaveBeenCalled();
  });
  it("accept → RPC with consent + hashed ip, queues e-mails to the buyer and staff (never inline)", async () => {
    const res = await transition(req("/x", { action: "accept", consent: true }), ctx(ORDER));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, status: "accepted", reference: "OBOYA-BR-128" });
    const [, args] = userRpc.mock.calls[0] as unknown as [string, { p_order_id: string; p_action: string; p_payload: Record<string, string> }];
    expect(userRpc.mock.calls[0][0]).toBe("customer_order_transition");
    expect(args.p_order_id).toBe(ORDER);
    expect(args.p_action).toBe("accept");
    expect(args.p_payload.consent).toBe("true");
    expect(args.p_payload.ip_hash).toMatch(/^[0-9a-f]{32}$/);
    expect(args.p_payload.ip_hash).not.toContain("203.0.113.9");
    const targets = enqueueEmail.mock.calls.map((c) => (c as unknown as [{ to: string; template: string }])[0]);
    expect(targets).toEqual(expect.arrayContaining([
      expect.objectContaining({ to: "buyer@acme.test", template: "accepted" }),
      expect.objectContaining({ to: "sales@oboya.test", template: "staff_customer_action", params: expect.objectContaining({ action: "accept", path: expect.stringMatching(/^\/admin\/orders\//) }) }),
    ]));
  });
  it("maps RPC failures to HTTP codes", async () => {
    userRpc.mockResolvedValueOnce({ data: null, error: { message: "quote_expired" } });
    expect((await transition(req("/x", { action: "accept", consent: true }), ctx(ORDER))).status).toBe(409);
    userRpc.mockResolvedValueOnce({ data: null, error: { message: "permission denied (42501) forbidden" } });
    expect((await transition(req("/x", { action: "decline" }), ctx(ORDER))).status).toBe(403);
    tables.customer_orders = [];
    expect((await transition(req("/x", { action: "cancel" }), ctx(ORDER))).status).toBe(404);
  });
  it("accepts the public reference as well as the id", async () => {
    const res = await transition(req("/x", { action: "decline", message: "too expensive" }), ctx("OBOYA-BR-128"));
    expect(res.status).toBe(200);
    expect(calls.some((c) => c.table === "customer_orders" && c.op === "eq" && c.args[0] === "reference")).toBe(true);
  });
});

describe("messages", () => {
  it("POST validates body, inserts via the service role (no client INSERT) and notifies staff; PATCH needs same origin", async () => {
    expect((await postMessage(req("/x", { body: "" }), ctx(ORDER))).status).toBe(400);
    tables.customer_order_messages = [{ id: "m1", author_type: "customer", author_label: "Maria", body: "Hi", read_by_customer_at: "2026-12-09T00:00:00Z", created_at: "2026-12-09T00:00:00Z" }];
    const res = await postMessage(req("/x", { body: "Hi" }), ctx(ORDER));
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ message: { id: "m1", authorType: "customer" } });
    const insert = calls.find((c) => c.op === "insert")!;
    expect(insert.args[0]).toMatchObject({ order_id: ORDER, author_type: "customer", author_id: "u1", body: "Hi" });
    expect(enqueueEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "sales@oboya.test", template: "staff_message", params: expect.objectContaining({ path: expect.stringMatching(/^\/admin\/orders\//) }) }));
    expect((await markRead(req("/x", undefined, "PATCH", null), ctx(ORDER))).status).toBe(403);
    expect((await markRead(req("/x", undefined, "PATCH"), ctx(ORDER))).status).toBe(200);
  });
  it("refuses messages on closed orders and rate limits at 20/h (S11)", async () => {
    tables.customer_orders[0].status = "closed";
    expect((await postMessage(req("/x", { body: "Hi" }), ctx(ORDER))).status).toBe(409);
    tables.customer_orders[0].status = "quoted";
    tables.customer_order_messages = [{ id: "m1", author_type: "customer", body: "Hi", created_at: "2026-12-09T00:00:00Z" }];
    let last = 0;
    for (let i = 0; i < 21; i += 1) last = (await postMessage(req("/x", { body: "Hi" }), ctx(ORDER))).status;
    expect(last).toBe(429);
  });
});

describe("GET documents/[versionId] (S15)", () => {
  it("redirects to a short-lived signed URL for the order's own company prefix", async () => {
    const res = await document(req("/x", undefined, "GET"), docCtx(ORDER, VERSION));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://signed.example/doc.pdf?token=x");
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(createSignedUrl).toHaveBeenCalledWith(`company/${COMPANY}/orders/${ORDER}/v1.pdf`, 60);
  });
  it("404 for other companies' paths, unknown versions and non-members", async () => {
    tables.customer_quote_versions = [{ id: VERSION, document_path: "company/other-company/orders/x/v1.pdf" }];
    expect((await document(req("/x", undefined, "GET"), docCtx(ORDER, VERSION))).status).toBe(404);
    expect((await document(req("/x", undefined, "GET"), docCtx(ORDER, "not-a-uuid"))).status).toBe(404);
    tables.customer_orders = [];
    tables.customer_quote_versions = [{ id: VERSION, document_path: `company/${COMPANY}/orders/${ORDER}/v1.pdf` }];
    expect((await document(req("/x", undefined, "GET"), docCtx(ORDER, VERSION))).status).toBe(404);
    expect(createSignedUrl).not.toHaveBeenCalled();
  });
});

describe("POST reorder", () => {
  it("re-validates against the live catalogue: skips unpublished items, clamps to MOQ, never returns prices", async () => {
    expect((await reorder(req("/x", undefined, "POST", null), ctx(ORDER))).status).toBe(403);
    const res = await reorder(req("/x"), ctx(ORDER));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.items).toEqual([{ productId: "SKU-1", variantId: null, quantity: 10, sku: "SKU-1", name: "Pot" }]);
    expect(json.skipped).toEqual([{ sku: "SKU-GONE", name: "Old" }]);
    expect(JSON.stringify(json)).not.toMatch(/price/i);
  });
});

describe("history (S7)", () => {
  it("404 for submissions not linked to the caller; safe projection otherwise", async () => {
    tables.cms_form_submissions = [{ id: SUB, status: "replied", created_at: "2026-03-14T00:00:00Z", data: {
      referenceId: "OBOYA-BR-087", email: "buyer@acme.test", items: [{ sku: "SKU-1", name: "Pot", quantity: 2 }], currency: "BRL", total: 10,
      meta: { ipHash: "secret" }, message: "hello",
    } }];
    expect((await historyDetail(req("/x", undefined, "GET"), { params: Promise.resolve({ submissionId: SUB }) })).status).toBe(404);
    tables.customer_submission_links = [{ submission_id: SUB }];
    const res = await historyDetail(req("/x", undefined, "GET"), { params: Promise.resolve({ submissionId: SUB }) });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text).entry).toMatchObject({ reference: "OBOYA-BR-087", status: "replied", itemCount: 1, total: 10 });
    expect(text).not.toContain("ipHash");
    expect(text).not.toContain("buyer@acme.test");
  });
  it("relink requires same origin and is limited to 5/day", async () => {
    expect((await relink(req("/x", undefined, "POST", null))).status).toBe(403);
    let last = 0;
    for (let i = 0; i < 6; i += 1) last = (await relink(req("/x"))).status;
    expect(last).toBe(429);
    expect(adminRpc).toHaveBeenCalledWith("customer_link_history", { p_user_id: "u1" });
  });
});
