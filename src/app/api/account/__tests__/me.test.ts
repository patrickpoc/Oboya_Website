import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
let dal: unknown;
vi.mock("@/lib/account/dal.server", () => ({ requireCustomerApi: async () => dal }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => {
      const b: Record<string, unknown> = {};
      for (const k of ["select", "eq", "neq", "is", "in", "order", "limit"]) b[k] = () => b;
      b.maybeSingle = async () => ({ data: null });
      b.then = (r: (v: unknown) => void) => r({ data: [] });
      return b;
    },
  }),
}));

import { GET } from "../me/route";

describe("GET /api/account/me", () => {
  it("401/403 with flags for non-customers", async () => {
    dal = { ok: false, status: 403, error: "no_profile" };
    const res = await GET();
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: "no_profile", authFlags: { password: true } });
  });
  it("200 signedIn:false with public flags only for anonymous visitors", async () => {
    dal = { ok: false, status: 401, error: "auth_required" };
    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({ signedIn: false, authFlags: { password: true } });
    expect(Object.keys(json).sort()).toEqual(["authFlags", "signedIn"]);
  });
  it("returns profile, completeness and no-store", async () => {
    dal = { ok: true, user: { id: "u1", email: "a@b.co" }, profile: { countryCode: "BR", fullName: "A", phoneE164: null } };
    const res = await GET();
    const json = await res.json();
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(json.completeness.complete).toBe(false);
    expect(json.email).toBe("a@b.co");
    expect(json.actionNeeded).toBe(0);
    expect(json.hasPassword).toBe(false);
  });
});
