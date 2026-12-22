import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));

type Call = { filters: Array<[string, string, unknown]> };
let calls: Call[] = [];
let counts: number[] = [];
const makeQuery = () => {
  const call: Call = { filters: [] };
  calls.push(call);
  const idx = calls.length - 1;
  const q: Record<string, unknown> = {
    eq: (c: string, v: unknown) => (call.filters.push(["eq", c, v]), q),
    in: (c: string, v: unknown) => (call.filters.push(["in", c, v]), q),
    gte: (c: string, v: unknown) => (call.filters.push(["gte", c, v]), q),
    then: (res: (v: unknown) => unknown) => res({ count: counts[idx] ?? 0, error: null }),
  };
  return q;
};
vi.mock("@/lib/supabase/admin", () => ({
  isServiceRoleConfigured: () => true,
  createServiceClient: () => ({ from: () => ({ select: (_c: string, o: unknown) => (expect(o).toEqual({ count: "exact", head: true }), makeQuery()) }) }),
}));

beforeEach(() => { calls = []; counts = []; });

describe("assertFormRateLimit", () => {
  it("uses exact head counts filtered by type, email variants and ip hash", async () => {
    const { assertFormRateLimit } = await import("../rate-limit");
    expect(await assertFormRateLimit({ type: "contact", email: " Ana@X.com ", ipHash: "h1" })).toEqual({ ok: true });
    expect(calls).toHaveLength(3);
    for (const c of calls) expect(c.filters).toContainEqual(["eq", "type", "contact"]);
    expect(calls[1].filters).toContainEqual(["in", "data->>email", ["Ana@X.com", "ana@x.com"]]);
    expect(calls[2].filters).toContainEqual(["eq", "data->meta->>ipHash", "h1"]);
  });
  it("blocks at the per-email, per-ip and global limits", async () => {
    const { assertFormRateLimit } = await import("../rate-limit");
    const input = { type: "quote", email: "a@x.com", ipHash: "h" } as const;
    counts = [0, 3, 0];
    expect((await assertFormRateLimit(input)).ok).toBe(false);
    calls = []; counts = [0, 0, 5];
    expect((await assertFormRateLimit(input)).ok).toBe(false);
    calls = []; counts = [1001, 0, 0];
    expect((await assertFormRateLimit(input)).ok).toBe(false);
  });
});
