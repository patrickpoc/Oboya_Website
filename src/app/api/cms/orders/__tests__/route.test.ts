import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const h = vi.hoisted(() => ({
  guard: vi.fn(),
  listAdminOrders: vi.fn(),
  getAdminOrder: vi.fn(),
  transitionOrder: vi.fn(),
  publishQuoteVersion: vi.fn(),
  getVersionDocumentUrl: vi.fn(),
  replyToOrder: vi.fn(),
  assignOrder: vi.fn(),
}));

vi.mock("@/lib/cms/server/require-cms-auth", () => ({ cmsGuard: h.guard }));
vi.mock("@/lib/supabase/admin", () => ({ isServiceRoleConfigured: () => true, createServiceClient: vi.fn() }));
vi.mock("@/lib/cms/server/customers.server", () => {
  class CustomerServiceError extends Error {
    constructor(public readonly status: 404 | 409 | 422, message: string) { super(message); }
  }
  return { CustomerServiceError };
});
vi.mock("@/lib/cms/server/orders.server", () => ({
  listAdminOrders: h.listAdminOrders,
  getAdminOrder: h.getAdminOrder,
  transitionOrder: h.transitionOrder,
  publishQuoteVersion: h.publishQuoteVersion,
  getVersionDocumentUrl: h.getVersionDocumentUrl,
  replyToOrder: h.replyToOrder,
  assignOrder: h.assignOrder,
  markOrderRead: vi.fn(),
  listAssignees: vi.fn(async () => []),
  listPaymentAccountOptions: vi.fn(async () => []),
  countOrdersNeedingAction: vi.fn(async () => 2),
}));

const ID = "11111111-1111-4111-8111-111111111111";
const VID = "22222222-2222-4222-8222-222222222222";
const user = { id: "u1", name: "Ana", role: "sales_manager", email: "a@oboya.cc", status: "active" };
const forbidden = () => ({ response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) });
const ctx = (params: Record<string, string>) => ({ params: Promise.resolve(params) });
const post = (url: string, body: BodyInit, headers: Record<string, string> = {}) =>
  new Request(`http://localhost:3000${url}`, { method: "POST", body, headers });
const jsonPost = (url: string, body: unknown) => post(url, JSON.stringify(body), { "Content-Type": "application/json" });

const detail = { items: [{ sku: "A", name: "A", quantity: 2, unit: null }], currency: "USD" };

beforeEach(() => {
  vi.clearAllMocks();
  h.guard.mockResolvedValue({ user });
  h.getAdminOrder.mockResolvedValue(detail);
});

describe("/api/cms/orders guards", () => {
  it("list requires customers.view", async () => {
    const { GET } = await import("../route");
    h.guard.mockResolvedValueOnce(forbidden());
    expect((await GET(new Request("http://localhost:3000/api/cms/orders"))).status).toBe(403);
    expect(h.guard).toHaveBeenCalledWith("customers", "view");
    expect(h.listAdminOrders).not.toHaveBeenCalled();
  });

  it("list forwards the parsed query and the actor", async () => {
    const { GET } = await import("../route");
    h.listAdminOrders.mockResolvedValueOnce({ items: [], total: 0 });
    const res = await GET(new Request("http://localhost:3000/api/cms/orders?status=action&assignee=me"));
    expect(res.status).toBe(200);
    expect(h.listAdminOrders).toHaveBeenCalledWith(expect.objectContaining({ status: "action", assignee: "me" }), user);
  });

  it("rejects non-uuid ids with 404 before touching data", async () => {
    const { GET } = await import("../[id]/route");
    expect((await GET(new Request("http://x"), ctx({ id: "nope" }))).status).toBe(404);
    expect(h.getAdminOrder).not.toHaveBeenCalled();
  });

  it("transition requires customers.edit and a staff action", async () => {
    const { POST } = await import("../[id]/transition/route");
    h.guard.mockResolvedValueOnce(forbidden());
    expect((await POST(jsonPost("/x", { action: "ship" }), ctx({ id: ID }))).status).toBe(403);
    expect(h.guard).toHaveBeenCalledWith("customers", "edit");
    expect((await POST(jsonPost("/x", { action: "accept" }), ctx({ id: ID }))).status).toBe(400);
    h.transitionOrder.mockResolvedValueOnce({ status: "shipped" });
    expect((await POST(jsonPost("/x", { action: "ship" }), ctx({ id: ID }))).status).toBe(200);
    expect(h.transitionOrder).toHaveBeenCalledWith(ID, "ship", user);
  });

  it("reply is signed by the server-side staff user, never by the body", async () => {
    const { POST } = await import("../[id]/messages/route");
    h.replyToOrder.mockResolvedValueOnce({ id: "m" });
    const res = await POST(jsonPost("/x", { body: "Hello", authorLabel: "Mallory" }), ctx({ id: ID }));
    expect(res.status).toBe(201);
    expect(h.replyToOrder).toHaveBeenCalledWith(ID, "Hello", user);
    expect((await POST(jsonPost("/x", { body: "  " }), ctx({ id: ID }))).status).toBe(400);
  });

  it("document URL is gated by customers.view", async () => {
    const { GET } = await import("../[id]/versions/[versionId]/document/route");
    h.getVersionDocumentUrl.mockResolvedValueOnce("https://signed");
    const res = await GET(new Request("http://x"), ctx({ id: ID, versionId: VID }));
    expect(await res.json()).toMatchObject({ url: "https://signed" });
    expect(h.guard).toHaveBeenCalledWith("customers", "view");
  });
});

describe("POST /api/cms/orders/[id]/versions", () => {
  const payload = JSON.stringify({ lines: [{ sku: "A", unitPrice: 5 }], validityDays: 10 });
  const form = (file?: File) => {
    const f = new FormData();
    f.set("payload", payload);
    if (file) f.set("file", file);
    return f;
  };

  it("publishes with a valid PDF", async () => {
    const { POST } = await import("../[id]/versions/route");
    h.publishQuoteVersion.mockResolvedValueOnce({ status: "quoted" });
    const pdf = new File([new TextEncoder().encode("%PDF-1.4 body")], "q.pdf", { type: "application/pdf" });
    const res = await POST(post("/x", form(pdf)), ctx({ id: ID }));
    expect(res.status).toBe(201);
    const [, input, file, actor] = h.publishQuoteVersion.mock.calls[0];
    expect(input).toMatchObject({ total: 10, currency: "USD" });
    expect(file.bytes.byteLength).toBeGreaterThan(5);
    expect(actor).toBe(user);
  });

  it("rejects spoofed PDFs, wrong types and bad prices without publishing", async () => {
    const { POST } = await import("../[id]/versions/route");
    const fake = new File([new TextEncoder().encode("<script>")], "q.pdf", { type: "application/pdf" });
    expect((await POST(post("/x", form(fake)), ctx({ id: ID }))).status).toBe(400);
    const png = new File([new TextEncoder().encode("%PDF-1.4")], "q.png", { type: "image/png" });
    expect((await POST(post("/x", form(png)), ctx({ id: ID }))).status).toBe(400);
    const bad = new FormData();
    bad.set("payload", JSON.stringify({ lines: [{ sku: "A", unitPrice: -2 }] }));
    expect((await POST(post("/x", bad), ctx({ id: ID }))).status).toBe(400);
    expect(h.publishQuoteVersion).not.toHaveBeenCalled();
  });

  it("is forbidden without customers.edit", async () => {
    const { POST } = await import("../[id]/versions/route");
    h.guard.mockResolvedValueOnce(forbidden());
    expect((await POST(post("/x", form()), ctx({ id: ID }))).status).toBe(403);
    expect(h.publishQuoteVersion).not.toHaveBeenCalled();
  });
});
