import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const getUserById = vi.fn();
const deleteUser = vi.fn();
const updated: string[] = [];
const db = {
  from: () => ({
    select: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: [{ id: "a" }, { id: "b" }, { id: "c" }], error: null }) }) }) }),
    update: () => ({ eq: async (_c: string, id: string) => { updated.push(id); return { error: null }; } }),
  }),
  auth: { admin: { getUserById: (id: string) => getUserById(id), deleteUser: (id: string) => deleteUser(id) } },
};
vi.mock("@/lib/supabase/admin", () => ({ createServiceClient: () => db, isServiceRoleConfigured: () => true }));

const call = async (auth?: string) => {
  const { GET } = await import("../route");
  return GET(new Request("http://x/api/cron/retry-auth-deletion", { headers: auth ? { authorization: auth } : {} }));
};

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "c");
  updated.length = 0;
  getUserById.mockReset().mockImplementation(async (id: string) => ({ data: { user: id === "a" ? null : { id } } }));
  deleteUser.mockReset().mockImplementation(async (id: string) => ({ error: id === "c" ? { message: "x" } : null }));
});

describe("GET /api/cron/retry-auth-deletion", () => {
  it("401 without the bearer", async () => {
    expect((await call()).status).toBe(401);
    expect(deleteUser).not.toHaveBeenCalled();
  });
  it("deletes existing auth users, skips gone ones, and rotates every row", async () => {
    const res = await call("Bearer c");
    expect(await res.json()).toEqual({ ok: true, pending: 2, removed: 1, failed: 1 });
    expect(deleteUser).not.toHaveBeenCalledWith("a");
    expect(updated).toEqual(["a", "b", "c"]);
  });
});
