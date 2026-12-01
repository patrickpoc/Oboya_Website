import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Call = { table: string; op: string; payload?: unknown; filters: Array<[string, unknown]> };

/**
 * Minimal Supabase service-client double: every query resolves from `results`
 * keyed by "table.op", and every call is recorded for assertions.
 */
function makeClient(results: Record<string, unknown>, authOverrides: Record<string, unknown> = {}) {
  const calls: Call[] = [];
  const from = (table: string) => {
    const call: Call = { table, op: "select", filters: [] };
    const result = () => {
      calls.push(call);
      const value = results[`${table}.${call.op}`];
      return Promise.resolve(value ?? { data: null, error: null });
    };
    const q: Record<string, unknown> = {
      select: () => q,
      insert: (payload: unknown) => ((call.op = "insert"), (call.payload = payload), q),
      upsert: (payload: unknown) => ((call.op = "upsert"), (call.payload = payload), q),
      update: (payload: unknown) => ((call.op = "update"), (call.payload = payload), q),
      delete: () => ((call.op = "delete"), q),
      eq: (column: string, value: unknown) => (call.filters.push([column, value]), q),
      in: () => q,
      order: () => q,
      limit: () => q,
      returns: () => q,
      maybeSingle: result,
      single: result,
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        result().then(resolve, reject),
    };
    return q;
  };
  const auth = {
    admin: {
      listUsers: vi.fn().mockResolvedValue({ data: { users: [] }, error: null }),
      createUser: vi.fn().mockResolvedValue({ data: { user: { id: "new-user" } }, error: null }),
      getUserById: vi.fn().mockResolvedValue({ data: { user: { id: "new-user", user_metadata: {} } }, error: null }),
      updateUserById: vi.fn().mockResolvedValue({ error: null }),
      deleteUser: vi.fn().mockResolvedValue({ error: null }),
      generateLink: vi.fn().mockResolvedValue({ data: { properties: { email_otp: "123456" } }, error: null }),
      ...authOverrides,
    },
  };
  return { client: { from, auth }, calls, auth };
}

let current = makeClient({});
vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: () => current.client,
  isServiceRoleConfigured: () => true,
}));

const profile = {
  sub: "sub-1",
  email: "Alice@Oboya.cc",
  displayName: "Alice",
  avatar: "https://cdn.example/alice.png",
  title: "Designer",
  country: "China",
  countryCode: "CN",
  location: null,
  phone: "+86 1",
  region: null,
  company: "Oboya",
  casdoorType: "normal-user",
  casdoorTags: [],
  casdoorRoles: [],
  organization: "oboyadev",
};

const pendingRow = {
  id: "11111111-1111-1111-1111-111111111111",
  sub: "sub-1",
  user_id: "new-user",
  email: "alice@oboya.cc",
  display_name: "Alice",
  intent: "login",
  status: "pending",
  created_at: "2026-12-01T00:00:00Z",
};

describe("Casdoor admin provisioning", () => {
  beforeEach(() => {
    vi.resetModules();
    delete process.env.CASDOOR_ALLOWED_USER_TYPES;
    delete process.env.CASDOOR_ALLOWED_EMAIL_DOMAINS;
    delete process.env.CASDOOR_ALLOWED_ORGANIZATIONS;
    delete process.env.CASDOOR_FORBIDDEN_USER_TAGS;
  });

  it("creates an inactive profile and a pending request on first sign-in, without an OTP", async () => {
    current = makeClient({
      "cms_casdoor_access_requests.insert": { data: pendingRow, error: null },
    });
    const { provisionCasdoorSession, CasdoorLinkError } = await import("../casdoor.server");

    await expect(provisionCasdoorSession(profile, Date.now())).rejects.toMatchObject({
      code: "pending",
    });
    await expect(provisionCasdoorSession(profile, Date.now())).rejects.toBeInstanceOf(CasdoorLinkError);

    const profileInsert = current.calls.find((c) => c.table === "cms_user_profiles" && c.op === "upsert");
    expect(profileInsert?.payload).toMatchObject({
      id: "new-user",
      status: "inactive",
      role: "viewer",
      must_change_password: false,
      phone: "+86 1",
      country_code: "CN",
      company: "Oboya",
    });
    expect(current.auth.admin.createUser).toHaveBeenCalledWith(
      expect.objectContaining({ email: "alice@oboya.cc", user_metadata: expect.objectContaining({ casdoor_created: true }) })
    );
    expect(current.auth.admin.generateLink).not.toHaveBeenCalled();
  });

  it("flags a sign-in that matches a pre-existing admin account for the reviewer", async () => {
    current = makeClient(
      { "cms_casdoor_access_requests.insert": { data: pendingRow, error: null } },
      {
        listUsers: vi.fn().mockResolvedValue({
          data: { users: [{ id: "old-admin", email: "alice@oboya.cc", user_metadata: {} }] },
          error: null,
        }),
      }
    );
    const { provisionCasdoorSession } = await import("../casdoor.server");

    await expect(provisionCasdoorSession(profile, Date.now())).rejects.toMatchObject({ code: "pending" });
    const request = current.calls.find((c) => c.table === "cms_casdoor_access_requests" && c.op === "insert");
    expect(request?.payload).toMatchObject({ user_id: "old-admin", target_existing: true, intent: "login" });
    expect(current.auth.admin.createUser).not.toHaveBeenCalled();
  });

  it("refuses a session for an approved identity whose account is inactive", async () => {
    current = makeClient({
      "cms_casdoor_sessions.select": { data: { user_id: "user-9" }, error: null },
      "cms_casdoor_access_requests.select": { data: { ...pendingRow, user_id: "user-9", status: "approved" }, error: null },
      "cms_user_profiles.select": { data: { status: "inactive" }, error: null },
    }, {
      getUserById: vi.fn().mockResolvedValue({ data: { user: { id: "user-9", email: "alice@oboya.cc" } }, error: null }),
    });
    const { provisionCasdoorSession } = await import("../casdoor.server");

    await expect(provisionCasdoorSession(profile, Date.now())).rejects.toMatchObject({ code: "inactive" });
    expect(current.auth.admin.generateLink).not.toHaveBeenCalled();
  });

  it("rejects policy failures before writing anything", async () => {
    process.env.CASDOOR_ALLOWED_EMAIL_DOMAINS = "oboya-horticulture.com";
    current = makeClient({});
    const { provisionCasdoorSession } = await import("../casdoor.server");

    await expect(provisionCasdoorSession(profile, Date.now())).rejects.toMatchObject({
      code: "policy",
      policyCode: "email_domain",
    });
    expect(current.calls).toHaveLength(0);
  });
});

describe("Casdoor profile sync", () => {
  it("fills only empty profile fields", async () => {
    const { emptyProfilePatch } = await import("../casdoor.server");
    expect(
      emptyProfilePatch(
        { ...profile, countryCode: "china" },
        { name: "Alice C.", job_title: null, phone: "+1 555", country_code: null, company: "", avatar_url: null }
      )
    ).toEqual({
      job_title: "Designer",
      country_code: "CN",
      company: "Oboya",
      avatar_url: "https://cdn.example/alice.png",
    });
  });

  it("never stores a non-https avatar", async () => {
    const { emptyProfilePatch } = await import("../casdoor.server");
    expect(emptyProfilePatch({ ...profile, avatar: "javascript:alert(1)" }, null)).not.toHaveProperty("avatar_url");
  });
});

describe("Casdoor back-channel logout enforcement", () => {
  const user = { user_metadata: { casdoor_sub: "sub-1", casdoor_auth_at: 1_700_000_000_000 } };

  it("rejects a session opened before the logout timestamp", async () => {
    current = makeClient({
      "cms_casdoor_sessions.select": { data: { logout_at: "2023-11-15T00:00:00.000Z" }, error: null },
    });
    const { isCasdoorSessionRevoked } = await import("../casdoor.server");
    expect(await isCasdoorSessionRevoked(user)).toBe(true);
  });

  it("keeps a session opened after the logout timestamp", async () => {
    current = makeClient({
      "cms_casdoor_sessions.select": { data: { logout_at: "2022-01-01T00:00:00.000Z" }, error: null },
    });
    const { isCasdoorSessionRevoked } = await import("../casdoor.server");
    expect(await isCasdoorSessionRevoked(user)).toBe(false);
  });

  it("ignores users without a Casdoor link", async () => {
    current = makeClient({});
    const { isCasdoorSessionRevoked } = await import("../casdoor.server");
    expect(await isCasdoorSessionRevoked({ user_metadata: {} })).toBe(false);
    expect(current.calls).toHaveLength(0);
  });
});
