import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => { throw new Error("user client must not be used"); }) }));
let serviceOn = true;
const insert = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({
  isServiceRoleConfigured: () => serviceOn,
  createServiceClient: () => ({ from: () => ({ insert }) }),
}));

const entry = { userId: "u", userName: "N", action: "create", module: "blog" as const, entityType: "blog_post" };

describe("addAuditLogDurable (supabase)", () => {
  beforeEach(() => {
    vi.resetModules();
    insert.mockReset();
    serviceOn = true;
  });

  it("skips (no user-session fallback) without a service role", async () => {
    serviceOn = false;
    const { addAuditLogDurable } = await import("../audit-logs.server");
    const log = await addAuditLogDurable(entry);
    expect(log.id).toBe("skipped");
    expect(insert).not.toHaveBeenCalled();
  });

  it("retries with legacy columns when new columns are missing", async () => {
    insert.mockResolvedValueOnce({ error: { code: "PGRST204", message: "col" } }).mockResolvedValueOnce({ error: null });
    const { addAuditLogDurable } = await import("../audit-logs.server");
    await addAuditLogDurable(entry);
    expect(insert).toHaveBeenCalledTimes(2);
    expect(insert.mock.calls[1][0]).not.toHaveProperty("entity_type");
    expect(insert.mock.calls[0][0]).toHaveProperty("entity_type", "blog_post");
  });

  it("throws on other insert errors", async () => {
    insert.mockResolvedValueOnce({ error: { code: "23505", message: "dup" } });
    const { addAuditLogDurable } = await import("../audit-logs.server");
    await expect(addAuditLogDurable(entry)).rejects.toThrow("dup");
  });
});
