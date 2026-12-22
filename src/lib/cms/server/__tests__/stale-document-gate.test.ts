import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cms/server/audit-logs.server", () => ({ addAuditLogDurable: vi.fn(), auditChange: vi.fn() }));
vi.mock("@/lib/cms/server/approval-policies.server", () => ({ readApprovalPoliciesDurable: async () => ({ policies: [] }) }));
vi.mock("@/lib/cms/server/change-requests.server", () => ({}));
vi.mock("@/lib/cms/server/approval-appliers.server", () => ({ getApplier: vi.fn() }));

const user = { id: "u" } as never;
const mk = (body: Record<string, unknown>, current: Record<string, unknown>) => {
  const save = vi.fn(async (b: unknown) => b);
  return {
    save,
    input: {
      user,
      changeType: "website.homepage" as never,
      entityId: "homepage",
      entityLabel: "Home",
      body,
      read: async () => current,
      save,
      revalidate: vi.fn(),
    },
  };
};

describe("gateSettingsDocument optimistic concurrency", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("409s with stale_document when updatedAt differs", async () => {
    const { gateSettingsDocument } = await import("../approvals.server");
    const { input, save } = mk({ a: 1, baseUpdatedAt: "t1" }, { updatedAt: "t2" });
    const res = await gateSettingsDocument(input);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "stale_document", updatedAt: "t2" });
    expect(save).not.toHaveBeenCalled();
  });

  it("applies when equal and never persists baseUpdatedAt", async () => {
    const { gateSettingsDocument } = await import("../approvals.server");
    const { input, save } = mk({ a: 1, baseUpdatedAt: "t1" }, { updatedAt: "t1" });
    expect((await gateSettingsDocument(input)).status).toBe(200);
    expect(save).toHaveBeenCalledWith({ a: 1 });
  });

  it("allows (and warns) when baseUpdatedAt is missing", async () => {
    const { gateSettingsDocument } = await import("../approvals.server");
    const { input } = mk({ a: 1 }, { updatedAt: "t2" });
    expect((await gateSettingsDocument(input)).status).toBe(200);
    expect(console.warn).toHaveBeenCalled();
  });
});
