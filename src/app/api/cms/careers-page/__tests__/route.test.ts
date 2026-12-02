import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const cmsGuard = vi.fn();
vi.mock("@/lib/cms/server/require-cms-auth", () => ({ cmsGuard }));
const readStrict = vi.fn();
const readDurable = vi.fn();
vi.mock("@/lib/cms/server/careers-page.server", () => ({
  readCareersPageSettingsStrict: readStrict,
  readCareersPageSettingsDurable: readDurable,
  saveCareersPageSettingsDurable: vi.fn(),
}));
vi.mock("@/lib/cms/revalidate-site", () => ({ revalidateCareersPage: vi.fn() }));
const gate = vi.fn();
vi.mock("@/lib/cms/server/approvals.server", () => ({
  gateSettingsDocument: gate,
  stripApprovalMeta: (b: unknown) => b,
  approvalErrorResponse: (e: unknown) => Response.json({ error: String(e) }, { status: 500 }),
}));

const deny = (status: number) => ({ response: Response.json({ error: "no" }, { status }) });

describe("/api/cms/careers-page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readDurable.mockResolvedValue({ public: true });
    readStrict.mockResolvedValue({ strict: true });
    gate.mockResolvedValue(Response.json({ ok: true }));
  });

  it("public GET is tolerant and needs no guard", async () => {
    const { GET } = await import("../route");
    const res = await GET(new Request("http://x/api/cms/careers-page"));
    expect(await res.json()).toEqual({ public: true });
    expect(cmsGuard).not.toHaveBeenCalled();
  });

  it.each([401, 403])("forEdit GET returns %i when guard fails", async (status) => {
    cmsGuard.mockResolvedValue(deny(status));
    const { GET } = await import("../route");
    const res = await GET(new Request("http://x/api/cms/careers-page?forEdit=1"));
    expect(res.status).toBe(status);
    expect(cmsGuard).toHaveBeenCalledWith("careers", "view");
  });

  it("forEdit GET uses the strict read and 503s on failure", async () => {
    cmsGuard.mockResolvedValue({ user: { id: "u" } });
    const { CmsReadError } = await import("@/lib/cms/server/strict-read");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { GET } = await import("../route");
    expect(await (await GET(new Request("http://x/a?forEdit=1"))).json()).toEqual({ strict: true });
    readStrict.mockRejectedValue(new CmsReadError("db"));
    expect((await GET(new Request("http://x/a?forEdit=1"))).status).toBe(503);
  });

  it("PUT requires careers edit and goes through the approval gate", async () => {
    cmsGuard.mockResolvedValue(deny(403));
    const { PUT } = await import("../route");
    const req = () =>
      new Request("http://x/a", { method: "PUT", body: JSON.stringify({ introTitle: { en: "A" } }) });
    expect((await PUT(req())).status).toBe(403);
    expect(cmsGuard).toHaveBeenCalledWith("careers", "edit");
    expect(gate).not.toHaveBeenCalled();

    cmsGuard.mockResolvedValue({ user: { id: "u" } });
    await PUT(req());
    expect(gate).toHaveBeenCalledWith(
      expect.objectContaining({
        changeType: "careers.page",
        body: expect.objectContaining({ introTitle: expect.objectContaining({ en: "A" }) }),
      })
    );
  });
});
