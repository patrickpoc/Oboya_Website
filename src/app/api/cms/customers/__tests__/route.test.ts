import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const h = vi.hoisted(() => ({
  guard: vi.fn(),
  serviceRole: vi.fn(() => true),
  listCustomers: vi.fn(),
  getCustomerDetail: vi.fn(),
  updateCompany: vi.fn(),
  setCompanyStatus: vi.fn(),
  addNote: vi.fn(),
  listNotes: vi.fn(),
  deleteNote: vi.fn(),
  audit: vi.fn(),
}));

vi.mock("@/lib/cms/server/require-cms-auth", () => ({ cmsGuard: h.guard }));
vi.mock("@/lib/supabase/admin", () => ({ isServiceRoleConfigured: h.serviceRole, createServiceClient: vi.fn() }));
vi.mock("@/lib/cms/server/audit-logs.server", () => ({ addAuditLogDurable: h.audit }));
vi.mock("@/lib/cms/server/customers.server", async () => {
  class CustomerServiceError extends Error {
    constructor(
      public readonly status: 404 | 409 | 422,
      message: string
    ) {
      super(message);
    }
  }
  return {
    CustomerServiceError,
    listCustomers: h.listCustomers,
    getCustomerDetail: h.getCustomerDetail,
    updateCompany: h.updateCompany,
    setCompanyStatus: h.setCompanyStatus,
    addNote: h.addNote,
    listNotes: h.listNotes,
    deleteNote: h.deleteNote,
  };
});

const ID = "11111111-1111-4111-8111-111111111111";
const admin = { id: "u1", name: "Ana", role: "admin", email: "a@oboya.cc", status: "active" };
const forbidden = () => ({ response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) });
const allow = (user = admin) => ({ user });

const req = (url: string, init?: RequestInit) => new Request(`http://localhost:3000${url}`, init);
const jsonReq = (url: string, method: string, body: unknown) =>
  req(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const ctx = (params: Record<string, string>) => ({ params: Promise.resolve(params) });

describe("/api/cms/customers guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.serviceRole.mockReturnValue(true);
  });

  it("GET list requires customers.view and forwards the parsed query", async () => {
    const { GET } = await import("../route");
    h.guard.mockResolvedValueOnce(forbidden());
    expect((await GET(req("/api/cms/customers"))).status).toBe(403);
    expect(h.listCustomers).not.toHaveBeenCalled();

    h.guard.mockResolvedValueOnce(allow());
    h.listCustomers.mockResolvedValueOnce({ items: [], total: 0 });
    const res = await GET(req("/api/cms/customers?country=br&type=bogus&page=2"));
    expect(res.status).toBe(200);
    expect(h.guard).toHaveBeenLastCalledWith("customers", "view");
    expect(h.listCustomers).toHaveBeenCalledWith(expect.objectContaining({ country: "BR", type: "", page: 2 }));
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("returns 503 when the service role is not configured", async () => {
    const { GET } = await import("../route");
    h.guard.mockResolvedValueOnce(allow());
    h.serviceRole.mockReturnValue(false);
    expect((await GET(req("/api/cms/customers"))).status).toBe(503);
  });

  it("detail: invalid id → 404 before any lookup; full tax id never leaves the detail payload", async () => {
    const { GET } = await import("../[id]/route");
    h.guard.mockResolvedValue(allow());
    expect((await GET(req("/api/cms/customers/abc"), ctx({ id: "abc" }))).status).toBe(404);
    expect(h.getCustomerDetail).not.toHaveBeenCalled();

    h.getCustomerDetail.mockResolvedValueOnce({ id: ID, legalName: "ACME", taxIdMasked: "••••0190", taxIdFull: "12345678000190" });
    const res = await GET(req(`/api/cms/customers/${ID}`), ctx({ id: ID }));
    const body = (await res.json()) as { customer: Record<string, unknown> };
    expect(body.customer.taxIdFull).toBeUndefined();
    expect(body.customer.taxIdMasked).toBe("••••0190");
  });

  it("PATCH company requires edit and validates the body against the country rule", async () => {
    const { PATCH } = await import("../[id]/route");
    h.guard.mockResolvedValueOnce(forbidden());
    expect((await PATCH(jsonReq(`/api/cms/customers/${ID}`, "PATCH", { legalName: "X" }), ctx({ id: ID }))).status).toBe(403);

    h.guard.mockResolvedValue(allow());
    h.getCustomerDetail.mockResolvedValue({ id: ID, countryCode: "BR", accountType: "company", taxIdFull: null });
    const bad = await PATCH(jsonReq(`/api/cms/customers/${ID}`, "PATCH", { taxId: "000", documentId: "cnpj" }), ctx({ id: ID }));
    expect(bad.status).toBe(400);
    expect(h.updateCompany).not.toHaveBeenCalled();

    const ok = await PATCH(jsonReq(`/api/cms/customers/${ID}`, "PATCH", { legalName: "ACME Ltda" }), ctx({ id: ID }));
    expect(ok.status).toBe(200);
    expect(h.guard).toHaveBeenLastCalledWith("customers", "edit");
    expect(h.updateCompany).toHaveBeenCalledWith(ID, { legalName: "ACME Ltda" }, admin);
  });

  it("status action validates and maps service errors", async () => {
    const { POST } = await import("../[id]/status/route");
    h.guard.mockResolvedValue(allow());
    expect((await POST(jsonReq(`/api/cms/customers/${ID}/status`, "POST", { action: "nuke" }), ctx({ id: ID }))).status).toBe(400);
    const { CustomerServiceError } = await import("@/lib/cms/server/customers.server");
    h.setCompanyStatus.mockRejectedValueOnce(new CustomerServiceError(404, "Customer not found"));
    expect((await POST(jsonReq(`/api/cms/customers/${ID}/status`, "POST", { action: "block" }), ctx({ id: ID }))).status).toBe(404);
    h.setCompanyStatus.mockRejectedValueOnce(new Error("db exploded with secret details"));
    const res = await POST(jsonReq(`/api/cms/customers/${ID}/status`, "POST", { action: "block" }), ctx({ id: ID }));
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("secret");
  });

  it("notes: create needs customers.create; delete of others' notes needs customers.delete", async () => {
    const notes = await import("../[id]/notes/route");
    h.guard.mockResolvedValueOnce(allow());
    expect((await notes.POST(jsonReq(`/api/cms/customers/${ID}/notes`, "POST", { body: "" }), ctx({ id: ID }))).status).toBe(400);
    expect(h.guard).toHaveBeenLastCalledWith("customers", "create");

    const del = await import("../[id]/notes/[noteId]/route");
    const viewer = { ...admin, role: "viewer" };
    h.guard.mockResolvedValueOnce(allow(viewer));
    expect((await del.DELETE(req(`/api/cms/customers/${ID}/notes/${ID}`, { method: "DELETE" }), ctx({ id: ID, noteId: ID }))).status).toBe(403);
    expect(h.deleteNote).not.toHaveBeenCalled();

    const salesManager = { ...admin, role: "sales_manager" };
    h.guard.mockResolvedValueOnce(allow(salesManager));
    await del.DELETE(req(`/api/cms/customers/${ID}/notes/${ID}`, { method: "DELETE" }), ctx({ id: ID, noteId: ID }));
    expect(h.deleteNote).toHaveBeenLastCalledWith(ID, ID, salesManager, false);

    h.guard.mockResolvedValueOnce(allow());
    await del.DELETE(req(`/api/cms/customers/${ID}/notes/${ID}`, { method: "DELETE" }), ctx({ id: ID, noteId: ID }));
    expect(h.deleteNote).toHaveBeenLastCalledWith(ID, ID, admin, true);
  });

  it("export is edit-gated, masked and rate-limited to 3/day per user", async () => {
    const { GET } = await import("../export/route");
    const { resetInMemoryRateLimitsForTests } = await import("@/lib/security/rate-limit");
    resetInMemoryRateLimitsForTests();
    h.guard.mockResolvedValue(allow());
    h.listCustomers.mockResolvedValue({
      items: [{ id: ID, legalName: "ACME", tradeName: null, countryCode: "BR", accountType: "company", taxIdType: "cnpj", taxIdMasked: "••••0190", status: "active", complete: true, memberCount: 1, openOrderCount: 0, orderCount: 0, lastActivityAt: "", createdAt: "", crmAccountId: null }],
      total: 1,
    });
    const first = await GET(req("/api/cms/customers/export"));
    expect(first.status).toBe(200);
    expect(first.headers.get("content-type")).toContain("text/csv");
    expect(await first.text()).toContain("••••0190");
    expect(h.guard).toHaveBeenLastCalledWith("customers", "edit");
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "customers.export", module: "customers" }));
    await GET(req("/api/cms/customers/export"));
    await GET(req("/api/cms/customers/export"));
    expect((await GET(req("/api/cms/customers/export"))).status).toBe(429);
  });
});
