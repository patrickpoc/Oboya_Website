import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));

const upsert = vi.fn();
let customerRow: unknown = null;
const client = {
  from: (table: string) => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({
          data: table === "customer_profiles" ? customerRow : null,
          error: null,
        }),
      }),
    }),
    upsert: (...a: unknown[]) => {
      upsert(...a);
      return {
        select: () => ({
          maybeSingle: async () => ({
            data: {
              id: "u1",
              name: "x",
              role: "super_admin",
              locale: "en",
              status: "active",
              must_change_password: false,
              created_at: "",
              updated_at: "",
            },
            error: null,
          }),
        }),
      };
    },
  }),
};
vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: () => client,
  isServiceRoleConfigured: () => true,
}));

describe("getOrCreateProfileForAuthUser provisioning", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    customerRow = null;
    process.env.CMS_BOOTSTRAP_ADMIN_EMAIL = "boss@oboya.com";
  });

  it("does not provision a non-bootstrap auth user", async () => {
    const { getOrCreateProfileForAuthUser } = await import("../users.server");
    expect(await getOrCreateProfileForAuthUser("u1", "cust@x.com")).toBeNull();
    expect(upsert).not.toHaveBeenCalled();
  });

  it("refuses customers even with the bootstrap email", async () => {
    const { getOrCreateProfileForAuthUser } = await import("../users.server");
    expect(await getOrCreateProfileForAuthUser("u1", "boss@oboya.com", "customer")).toBeNull();
    customerRow = { id: "u1" };
    expect(await getOrCreateProfileForAuthUser("u1", "boss@oboya.com")).toBeNull();
    expect(upsert).not.toHaveBeenCalled();
  });

  it("provisions the bootstrap admin", async () => {
    const { getOrCreateProfileForAuthUser } = await import("../users.server");
    expect(await getOrCreateProfileForAuthUser("u1", "Boss@oboya.com")).not.toBeNull();
    expect(upsert).toHaveBeenCalledTimes(1);
  });
});
