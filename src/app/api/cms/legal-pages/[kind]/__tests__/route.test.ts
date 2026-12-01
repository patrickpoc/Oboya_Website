import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const cmsGuard = vi.fn();
vi.mock("@/lib/cms/server/require-cms-auth", () => ({ cmsGuard }));
const readStrict = vi.fn();
const readDurable = vi.fn();
vi.mock("@/lib/cms/server/legal-pages.server", () => ({
  readLegalPageSettingsStrict: readStrict,
  readLegalPageSettingsDurable: readDurable,
  saveLegalPageSettingsDurable: vi.fn(),
}));
vi.mock("@/lib/cms/revalidate-site", () => ({ revalidateLegalPages: vi.fn() }));
const gate = vi.fn();
vi.mock("@/lib/cms/server/approvals.server", () => ({
  gateSettingsDocument: gate,
  approvalErrorResponse: (e: unknown) => Response.json({ error: String(e) }, { status: 500 }),
}));

const deny = (status: number) => ({ response: Response.json({ error: "no" }, { status }) });
const ctx = (kind: string) => ({ params: Promise.resolve({ kind }) });

describe("/api/cms/legal-pages/[kind]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readDurable.mockResolvedValue({ public: true });
    readStrict.mockResolvedValue({ strict: true });
    gate.mockResolvedValue(Response.json({ ok: true }));
  });

  it("public GET is tolerant and needs no guard; unknown kind is 404", async () => {
    const { GET } = await import("../route");
    expect(await (await GET(new Request("http://x/a"), ctx("terms"))).json()).toEqual({ public: true });
    expect(cmsGuard).not.toHaveBeenCalled();
    expect((await GET(new Request("http://x/a"), ctx("nope"))).status).toBe(404);
  });

  it.each([401, 403])("forEdit GET returns %i when guard fails", async (status) => {
    cmsGuard.mockResolvedValue(deny(status));
    const { GET } = await import("../route");
    const res = await GET(new Request("http://x/a?forEdit=1"), ctx("privacy"));
    expect(res.status).toBe(status);
    expect(cmsGuard).toHaveBeenCalledWith("website", "view");
    expect(readStrict).not.toHaveBeenCalled();
  });

  it("forEdit GET uses the strict read and 503s on failure", async () => {
    cmsGuard.mockResolvedValue({ user: { id: "u" } });
    const { CmsReadError } = await import("@/lib/cms/server/strict-read");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { GET } = await import("../route");
    expect(await (await GET(new Request("http://x/a?forEdit=1"), ctx("terms"))).json()).toEqual({ strict: true });
    readStrict.mockRejectedValue(new CmsReadError("db"));
    expect((await GET(new Request("http://x/a?forEdit=1"), ctx("terms"))).status).toBe(503);
  });

  it("PUT requires website edit and goes through the approval gate per kind", async () => {
    cmsGuard.mockResolvedValue(deny(403));
    const { PUT } = await import("../route");
    const req = () =>
      new Request("http://x/a", { method: "PUT", body: JSON.stringify({ locales: { en: { heroTitle: "A" } } }) });
    expect((await PUT(req(), ctx("privacy"))).status).toBe(403);
    expect(cmsGuard).toHaveBeenCalledWith("website", "edit");
    expect(gate).not.toHaveBeenCalled();

    cmsGuard.mockResolvedValue({ user: { id: "u" } });
    await PUT(req(), ctx("privacy"));
    expect(gate).toHaveBeenCalledWith(
      expect.objectContaining({
        changeType: "website.privacy",
        entityId: "privacy",
        body: expect.objectContaining({ locales: expect.objectContaining({ en: expect.objectContaining({ heroTitle: "A" }) }) }),
      })
    );
    await PUT(req(), ctx("terms"));
    expect(gate).toHaveBeenLastCalledWith(expect.objectContaining({ changeType: "website.terms" }));
  });
});
