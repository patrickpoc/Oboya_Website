import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const addAuditLogDurable = vi.fn().mockResolvedValue({});
vi.mock("@/lib/cms/server/audit-logs.server", () => ({ addAuditLogDurable }));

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
      lt: () => q,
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
      getUserById: vi.fn().mockResolvedValue({ data: { user: { id: "new-user", user_metadata: {}, app_metadata: {} } }, error: null }),
      updateUserById: vi.fn().mockResolvedValue({ error: null }),
      deleteUser: vi.fn().mockResolvedValue({ error: null }),
      generateLink: vi.fn().mockResolvedValue({ data: { properties: { email_otp: "123456" } }, error: null }),
      ...authOverrides,
    },
  };
  const rpc = vi.fn(async (name: string) => results[`rpc.${name}`] ?? { data: null, error: null });
  return { client: { from, auth, rpc }, calls, auth, rpc };
}

let current = makeClient({});
vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: () => current.client,
  isServiceRoleConfigured: () => true,
}));

const profile = {
  sub: "sub-1",
  email: "Alice@Oboya.cc",
  emailVerified: true,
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
  user_id: null,
  email: "alice@oboya.cc",
  display_name: "Alice",
  casdoor_type: "normal-user",
  intent: "login",
  status: "pending",
  created_at: "2026-12-01T00:00:00Z",
};

describe("Casdoor login provisioning", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    delete process.env.CASDOOR_ALLOWED_USER_TYPES;
    delete process.env.CASDOOR_ALLOWED_EMAIL_DOMAINS;
    delete process.env.CASDOOR_ALLOWED_ORGANIZATIONS;
    delete process.env.CASDOOR_FORBIDDEN_USER_TAGS;
  });

  it("files a pending request without creating an auth user, profile or OTP", async () => {
    current = makeClient({
      "cms_casdoor_access_requests.insert": { data: pendingRow, error: null },
    });
    const { provisionCasdoorSession, CasdoorLinkError } = await import("../casdoor.server");

    await expect(provisionCasdoorSession(profile, Date.now())).rejects.toMatchObject({ code: "pending" });
    await expect(provisionCasdoorSession(profile, Date.now())).rejects.toBeInstanceOf(CasdoorLinkError);

    const request = current.calls.find((c) => c.table === "cms_casdoor_access_requests" && c.op === "insert");
    expect(request?.payload).toMatchObject({ user_id: null, intent: "login", status: "pending" });
    expect(current.auth.admin.createUser).not.toHaveBeenCalled();
    expect(current.calls.some((c) => c.table === "cms_user_profiles")).toBe(false);
    expect(current.auth.admin.generateLink).not.toHaveBeenCalled();
  });

  it("never attaches to an existing account by email: link_required, nothing written", async () => {
    current = makeClient({ "rpc.cms_casdoor_find_user_id_by_email": { data: "old-admin", error: null } });
    const { provisionCasdoorSession } = await import("../casdoor.server");

    await expect(provisionCasdoorSession(profile, Date.now())).rejects.toMatchObject({ code: "link_required" });
    expect(current.calls.some((c) => c.op === "insert" || c.op === "upsert" || c.op === "update")).toBe(false);
    expect(current.auth.admin.generateLink).not.toHaveBeenCalled();
    expect(current.auth.admin.updateUserById).not.toHaveBeenCalled();
  });

  it("ignores a user-writable casdoor_sub: only the binding table links an account", async () => {
    current = makeClient(
      { "rpc.cms_casdoor_find_user_id_by_email": { data: "old-admin", error: null } },
      {
        getUserById: vi.fn().mockResolvedValue({
          data: { user: { id: "old-admin", email: "alice@oboya.cc", user_metadata: { casdoor_sub: "sub-1" } } },
          error: null,
        }),
      }
    );
    const { provisionCasdoorSession } = await import("../casdoor.server");
    await expect(provisionCasdoorSession(profile, Date.now())).rejects.toMatchObject({ code: "link_required" });
  });

  it("checks emailVerified before any email lookup (no account enumeration)", async () => {
    current = makeClient({ "rpc.cms_casdoor_find_user_id_by_email": { data: "old-admin", error: null } });
    const { provisionCasdoorSession } = await import("../casdoor.server");

    await expect(
      provisionCasdoorSession({ ...profile, emailVerified: false }, Date.now())
    ).rejects.toMatchObject({ code: "email_unverified" });
    expect(current.rpc).not.toHaveBeenCalled();
  });

  it("re-points an anonymous pending request when the user links from their profile", async () => {
    current = makeClient({
      "cms_casdoor_access_requests.select": { data: pendingRow, error: null },
      "cms_casdoor_access_requests.update": { data: { ...pendingRow, user_id: "u1", intent: "link" }, error: null },
    });
    const { requestCasdoorLink } = await import("../casdoor.server");

    await requestCasdoorLink(profile, "u1").catch(() => undefined);
    const update = current.calls.find((c) => c.table === "cms_casdoor_access_requests" && c.op === "update");
    expect(update?.payload).toMatchObject({ user_id: "u1", intent: "link" });
    expect(current.calls.some((c) => c.op === "insert")).toBe(false);
  });

  it("requires a verified Casdoor email for a new account", async () => {
    current = makeClient({});
    const { provisionCasdoorSession } = await import("../casdoor.server");
    await expect(
      provisionCasdoorSession({ ...profile, emailVerified: false }, Date.now())
    ).rejects.toMatchObject({ code: "email_unverified" });
    expect(current.calls.some((c) => c.op === "insert")).toBe(false);
  });

  it("keeps a rejected identity rejected on its next attempt", async () => {
    current = makeClient({
      "cms_casdoor_access_requests.select": { data: { ...pendingRow, status: "rejected" }, error: null },
    });
    const { provisionCasdoorSession } = await import("../casdoor.server");
    await expect(provisionCasdoorSession(profile, Date.now())).rejects.toMatchObject({ code: "rejected" });
    expect(current.calls.some((c) => c.op === "insert")).toBe(false);
  });

  it("refuses a session for a bound identity whose account is inactive", async () => {
    current = makeClient(
      {
        "cms_casdoor_sessions.select": { data: { user_id: "user-9" }, error: null },
        "cms_user_profiles.select": { data: { status: "inactive" }, error: null },
      },
      {
        getUserById: vi.fn().mockResolvedValue({ data: { user: { id: "user-9", email: "alice@oboya.cc" } }, error: null }),
      }
    );
    const { provisionCasdoorSession } = await import("../casdoor.server");

    await expect(provisionCasdoorSession(profile, Date.now())).rejects.toMatchObject({ code: "inactive" });
    expect(current.auth.admin.generateLink).not.toHaveBeenCalled();
  });

  it("signs a bound, active identity in and stores the snapshot in app_metadata only", async () => {
    current = makeClient(
      {
        "cms_casdoor_sessions.select": { data: { user_id: "user-9" }, error: null },
        "cms_user_profiles.select": { data: { status: "active" }, error: null },
      },
      {
        getUserById: vi.fn().mockResolvedValue({
          data: { user: { id: "user-9", email: "bound@oboya.cc", app_metadata: { has_password: true } } },
          error: null,
        }),
      }
    );
    const { provisionCasdoorSession } = await import("../casdoor.server");

    await expect(provisionCasdoorSession(profile, 1000)).resolves.toMatchObject({
      email: "bound@oboya.cc",
      otp: "123456",
      userId: "user-9",
    });
    const update = current.auth.admin.updateUserById.mock.calls[0][1];
    expect(update).not.toHaveProperty("user_metadata");
    expect(update.app_metadata).toMatchObject({ has_password: true, casdoor_sub: "sub-1" });
    const upsert = current.calls.find((c) => c.table === "cms_casdoor_sessions" && c.op === "upsert");
    expect(upsert?.payload).not.toHaveProperty("logout_at");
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

describe("Casdoor approval", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    delete process.env.CASDOOR_ALLOWED_EMAIL_DOMAINS;
    delete process.env.CASDOOR_ALLOWED_USER_TYPES;
    delete process.env.CASDOOR_ALLOWED_ORGANIZATIONS;
    delete process.env.CASDOOR_FORBIDDEN_USER_TAGS;
  });
  const input = { requestId: pendingRow.id, actorId: "root", actorName: "Root", role: "viewer", note: null };

  it("claims the request first, then creates the user with app_metadata flags", async () => {
    current = makeClient({
      "cms_casdoor_access_requests.select": { data: pendingRow, error: null },
      "cms_casdoor_access_requests.update": { data: { ...pendingRow, status: "approved" }, error: null },
    });
    const { approveCasdoorRequest } = await import("../casdoor.server");

    await expect(approveCasdoorRequest(input)).resolves.toMatchObject({ status: "approved", userId: "new-user" });

    const claim = current.calls.findIndex((c) => c.table === "cms_casdoor_access_requests" && c.op === "update");
    const profileWrite = current.calls.findIndex((c) => c.table === "cms_user_profiles" && c.op === "upsert");
    expect(claim).toBeGreaterThanOrEqual(0);
    expect(profileWrite).toBeGreaterThan(claim);
    const args = current.auth.admin.createUser.mock.calls[0][0];
    expect(args.app_metadata).toMatchObject({ casdoor_created: true, casdoor_sub: "sub-1" });
    expect(args.user_metadata).not.toHaveProperty("casdoor_created");
    expect(current.calls[profileWrite].payload).toMatchObject({ status: "active", role: "viewer" });
    expect(addAuditLogDurable).toHaveBeenCalledWith(expect.objectContaining({ action: "casdoor.approve", module: "users" }));
  });

  it("loses the race gracefully: a request already claimed creates nothing", async () => {
    current = makeClient({
      "cms_casdoor_access_requests.select": { data: pendingRow, error: null },
      "cms_casdoor_access_requests.update": { data: null, error: null },
    });
    const { approveCasdoorRequest } = await import("../casdoor.server");

    await expect(approveCasdoorRequest(input)).rejects.toMatchObject({ code: "not_found" });
    expect(current.auth.admin.createUser).not.toHaveBeenCalled();
    expect(current.calls.some((c) => c.table === "cms_user_profiles")).toBe(false);
  });

  it("puts the request back in the queue and removes the new user when activation fails", async () => {
    current = makeClient({
      "cms_casdoor_access_requests.select": { data: pendingRow, error: null },
      "cms_casdoor_access_requests.update": { data: { ...pendingRow, status: "approved" }, error: null },
      "cms_user_profiles.upsert": { data: null, error: { message: "boom" } },
    });
    const { approveCasdoorRequest } = await import("../casdoor.server");

    await expect(approveCasdoorRequest(input)).rejects.toMatchObject({ code: "failed" });
    expect(current.auth.admin.deleteUser).toHaveBeenCalledWith("new-user");
    const revert = current.calls.filter((c) => c.table === "cms_casdoor_access_requests" && c.op === "update").pop();
    expect(revert?.payload).toMatchObject({ status: "pending", user_id: null });
  });
});

describe("Casdoor password gate uses app_metadata only", () => {
  const withUser = (user: Record<string, unknown>) =>
    makeClient(
      { "cms_casdoor_sessions.select": { data: { sub: "sub-1", updated_at: "x" }, error: null } },
      { getUserById: vi.fn().mockResolvedValue({ data: { user: { id: "u", ...user } }, error: null }) }
    );

  it("does not let user_metadata make an account unlinkable or flag it as password-bearing", async () => {
    current = withUser({
      app_metadata: { casdoor_created: true },
      user_metadata: { casdoor_created: false, has_password: true },
    });
    const { getCasdoorLinkInfo, unlinkCasdoorAccount } = await import("../casdoor.server");
    expect((await getCasdoorLinkInfo("u")).canUnlink).toBe(false);
    await expect(unlinkCasdoorAccount("u")).rejects.toMatchObject({ code: "no_password" });
  });

  it("allows unlinking once app_metadata records a password", async () => {
    current = withUser({ app_metadata: { casdoor_created: true, has_password: true } });
    const { getCasdoorLinkInfo } = await import("../casdoor.server");
    expect((await getCasdoorLinkInfo("u")).canUnlink).toBe(true);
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
  beforeEach(() => vi.clearAllMocks());

  it("deletes the linked user's Supabase sessions server-side", async () => {
    current = makeClient({ "cms_casdoor_sessions.select": { data: { user_id: "user-9" }, error: null } });
    const { revokeCasdoorSessions } = await import("../casdoor.server");

    expect(await revokeCasdoorSessions("sub-1")).toBe(true);
    expect(current.rpc).toHaveBeenCalledWith("cms_casdoor_revoke_user_sessions", { p_user_id: "user-9" });
    expect(addAuditLogDurable).toHaveBeenCalledWith(
      expect.objectContaining({ action: "casdoor.backchannel_logout", userId: "user-9" })
    );
  });

  it("does nothing for a subject that is not linked", async () => {
    current = makeClient({});
    const { revokeCasdoorSessions } = await import("../casdoor.server");
    expect(await revokeCasdoorSessions("unknown")).toBe(false);
    expect(current.rpc).not.toHaveBeenCalled();
  });

  it("reports an already-seen jti as a replay", async () => {
    current = makeClient({ "cms_casdoor_logout_tokens.insert": { data: null, error: { code: "23505", message: "dup" } } });
    const { recordCasdoorLogoutToken } = await import("../casdoor.server");
    expect(await recordCasdoorLogoutToken("jti-1", new Date(Date.now() + 1000))).toBe(false);
  });
});
