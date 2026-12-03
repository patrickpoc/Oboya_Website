import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
let guard: unknown;
vi.mock("@/lib/cms/server/require-cms-auth", () => ({ cmsGuardSuperAdmin: async () => guard }));
const queryAuditLogs = vi.fn();
const auditChange = vi.fn();
vi.mock("@/lib/cms/server/audit-logs.server", () => ({ queryAuditLogs, auditChange }));

describe("GET /api/cms/audit-logs", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 403 for non super admins without querying", async () => {
    const { NextResponse } = await import("next/server");
    guard = { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
    const { GET } = await import("../route");
    const res = await GET(new Request("http://x/api/cms/audit-logs"));
    expect(res.status).toBe(403);
    expect(queryAuditLogs).not.toHaveBeenCalled();
  });

  it("passes filters through for super admins", async () => {
    guard = { user: { id: "u", role: "super_admin", name: "S" } };
    queryAuditLogs.mockResolvedValue({ items: [], total: 0, page: 2, pageSize: 25, users: [] });
    const { GET } = await import("../route");
    const res = await GET(new Request("http://x/api/cms/audit-logs?page=2&module=blog&q=hi"));
    expect(res.status).toBe(200);
    expect(queryAuditLogs).toHaveBeenCalledWith(expect.objectContaining({ page: 2, module: "blog", q: "hi" }));
  });

  it("rejects invalid GET params with 400", async () => {
    guard = { user: { id: "u", role: "super_admin", name: "S" } };
    const { GET } = await import("../route");
    for (const qs of ["pageSize=500", "page=0", "userId=nope", "from=12/01/2026", "module=evil"]) {
      const res = await GET(new Request(`http://x/api/cms/audit-logs?${qs}`));
      expect(res.status).toBe(400);
    }
    expect(queryAuditLogs).not.toHaveBeenCalled();
  });

  it("POST validates, forces manual entries and reports failures", async () => {
    guard = { user: { id: "u", role: "super_admin", name: "S" } };
    const { POST } = await import("../route");
    const post = (body: string) =>
      POST(new Request("http://x/api/cms/audit-logs", { method: "POST", body }));
    expect((await post("{bad")).status).toBe(400);
    expect((await post(JSON.stringify({ action: "x".repeat(81), module: "blog" }))).status).toBe(400);
    expect((await post(JSON.stringify({ action: "a", module: "nope" }))).status).toBe(400);
    auditChange.mockResolvedValueOnce(true);
    const ok = await post(JSON.stringify({ action: "note", module: "blog", entityType: "blog_post", userId: "forged" }));
    expect(ok.status).toBe(201);
    expect(auditChange).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: "manual", action: "manual.note", user: expect.objectContaining({ id: "u" }) })
    );
    auditChange.mockResolvedValueOnce(false);
    expect((await post(JSON.stringify({ action: "note", module: "blog" }))).status).toBe(503);
  });
});
