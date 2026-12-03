import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => false }));
let disk = "[]";
vi.mock("node:fs/promises", () => ({ readFile: async () => disk }));
vi.mock("@/lib/cms/server/local-fs.server", () => ({
  writeLocalJsonFile: vi.fn(async (_p: string, data: unknown) => {
    disk = JSON.stringify(data);
  }),
}));

describe("auditChange", () => {
  beforeEach(() => vi.resetModules());

  it("records who/where/what and never throws", async () => {
    const { auditChange, queryAuditLogs } = await import("../audit-logs.server");
    await auditChange({
      user: { id: "u1", name: "Ana", email: "ana@x.com" },
      module: "case_studies",
      entityType: "case_study",
      entityId: "cs-1",
      label: "Automating Efficiency",
      action: "update",
      before: { title: "A", token: "secret1" },
      after: { title: "B", token: "secret2" },
    });
    const page = await queryAuditLogs({ module: "case_studies" });
    const e = page.items[0];
    expect(e).toMatchObject({ userName: "Ana", userEmail: "ana@x.com", entityLabel: "Automating Efficiency", action: "update" });
    expect(JSON.stringify(e.changes)).not.toContain("secret");
    expect(e.createdAt).toBeTruthy();
  });

  it("swallows storage errors", async () => {
    vi.doMock("@/lib/cms/server/local-fs.server", () => ({
      writeLocalJsonFile: vi.fn(async () => {
        throw new Error("disk");
      }),
    }));
    const { auditChange } = await import("../audit-logs.server");
    await expect(
      auditChange({ user: { id: "u", name: "N" }, module: "blog", entityType: "x", action: "create" })
    ).resolves.toBe(false);
  });
});
