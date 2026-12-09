import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true, getSupabaseEnv: () => ({ url: "u", anonKey: "k" }) }));

let user: { id: string; email: string; app_metadata: Record<string, unknown> } | null = null;
const userRpc = vi.fn(async (..._a: unknown[]) => ({ data: null as unknown, error: null as null | { message: string } }));
const signOut = vi.fn(async () => ({}));
let members: unknown[] = [];
const profileUpdate = vi.fn(() => ({ eq: async () => ({ error: null }) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user } }), signOut },
    rpc: userRpc,
    from: () => ({ update: profileUpdate, select: () => ({ eq: () => ({ eq: async () => ({ data: members }) }) }) }),
  }),
}));

let identity: string = "none";
let existing: { id: string; status: string } | null = null;
const insert = vi.fn(async (..._a: unknown[]) => ({ error: null as null | { message: string } }));
const adminRpc = vi.fn(async (name: string, ..._a: unknown[]) =>
  name === "account_identity_for_email" ? { data: identity, error: null } : { data: 2, error: null });
const updateUserById = vi.fn(async (..._a: unknown[]) => ({ error: null }));
vi.mock("@/lib/supabase/admin", () => ({
  isServiceRoleConfigured: () => true,
  createServiceClient: () => ({
    rpc: adminRpc,
    auth: { admin: { updateUserById } },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: existing }) }) }), insert }),
  }),
}));

let customer: unknown = { ok: true, user: { id: "u1" }, profile: { countryCode: "BR" } };
vi.mock("@/lib/account/dal.server", () => ({ requireCustomerApi: async () => customer }));

import { resetAccountRateLimits } from "@/lib/account/api.server";
import { PRIVACY_NOTICE_VERSION } from "@/lib/security/privacy-notice";
import { POST as bootstrap } from "../bootstrap/route";
import { POST as logout } from "../auth/logout/route";
import { POST as company } from "../company/route";
import { POST as country } from "../profile/country/route";

const req = (path: string, body: unknown, origin: string | null = "http://localhost") =>
  new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", host: "localhost", ...(origin ? { origin } : {}) },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  resetAccountRateLimits();
  user = { id: "u1", email: "a@b.co", app_metadata: {} };
  identity = "none";
  existing = null;
  members = [];
  customer = { ok: true, user: { id: "u1" }, profile: { countryCode: "BR" } };
});

describe("POST /api/account/bootstrap", () => {
  it("rejects cross-origin and missing origin (S9)", async () => {
    expect((await bootstrap(req("/api/account/bootstrap", { country: "BR" }, "https://evil.test"))).status).toBe(403);
    expect((await bootstrap(req("/api/account/bootstrap", { country: "BR" }, null))).status).toBe(403);
  });
  it("401 without session, 400 on bad country", async () => {
    user = null;
    expect((await bootstrap(req("/api/account/bootstrap", { country: "BR" }))).status).toBe(401);
    user = { id: "u1", email: "a@b.co", app_metadata: {} };
    expect((await bootstrap(req("/api/account/bootstrap", { country: "ZZZ" }))).status).toBe(400);
  });
  it("409 staff_account when the e-mail belongs to staff; nothing is written", async () => {
    identity = "staff";
    const res = await bootstrap(req("/api/account/bootstrap", { country: "BR" }));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: "staff_account" });
    expect(insert).not.toHaveBeenCalled();
    expect(updateUserById).not.toHaveBeenCalled();
  });
  it("creates profile, sets app_metadata via service role, records privacy consent, links history", async () => {
    const res = await bootstrap(req("/api/account/bootstrap", { country: "br", locale: "pt-BR" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, created: true, linked: 2, hasPassword: false });
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ id: "u1", country_code: "BR", locale: "pt-BR" }));
    expect(updateUserById).toHaveBeenCalledWith("u1", { app_metadata: { account_type: "customer" } });
    expect(userRpc).toHaveBeenCalledWith("customer_record_consent", expect.objectContaining({ p_kind: "privacy", p_version: PRIVACY_NOTICE_VERSION, p_granted: true }));
    expect(adminRpc).toHaveBeenCalledWith("customer_link_history", { p_user_id: "u1" });
  });
  it("is idempotent for existing customers (no insert, no new consent)", async () => {
    existing = { id: "u1", status: "active" };
    user = { id: "u1", email: "a@b.co", app_metadata: { account_type: "customer", has_password: true } };
    const res = await bootstrap(req("/api/account/bootstrap", { country: "BR" }));
    expect(await res.json()).toMatchObject({ created: false, hasPassword: true });
    expect(insert).not.toHaveBeenCalled();
    expect(userRpc).not.toHaveBeenCalled();
    expect(updateUserById).not.toHaveBeenCalled();
  });
  it("maps the DB identity guard to 409 staff_account", async () => {
    insert.mockResolvedValueOnce({ error: { message: "account_type_conflict" } });
    expect((await bootstrap(req("/api/account/bootstrap", { country: "BR" }))).status).toBe(409);
  });
  it("rate limits per user", async () => {
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await bootstrap(req("/api/account/bootstrap", { country: "BR" }))).status;
    expect(last).toBe(429);
  });
});

describe("POST /api/account/auth/logout", () => {
  it("checks origin then signs out", async () => {
    expect((await logout(req("/api/account/auth/logout", {}, "https://evil.test"))).status).toBe(403);
    expect((await logout(req("/api/account/auth/logout", {}))).status).toBe(200);
    expect(signOut).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/account/company", () => {
  const body = { fullName: "Maria", accountType: "company", legalName: "ACME", phone: "+55 11 91234-5678" };
  it("403 for staff / no_profile, 401 anonymous", async () => {
    customer = { ok: false, status: 403, error: "staff_account" };
    expect((await company(req("/api/account/company", body))).status).toBe(403);
    customer = { ok: false, status: 401, error: "auth_required" };
    expect((await company(req("/api/account/company", body))).status).toBe(401);
  });
  it("validates phone against the country server-side", async () => {
    const res = await company(req("/api/account/company", { ...body, phone: "+1 555 010 0000" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ field: "phone" });
  });
  it("creates the company with the profile country currency, never trusting client country", async () => {
    const res = await company(req("/api/account/company", { ...body, country: "US" }));
    expect(res.status).toBe(201);
    expect(userRpc).toHaveBeenCalledWith("customer_create_company", {
      p: expect.objectContaining({ account_type: "company", legal_name: "ACME", phone_e164: "+5511912345678" }),
    });
  });
  it("never creates a second company for a user with an active membership (invitee): profile only", async () => {
    members = [{ role: "buyer", created_at: "2026-12-01", customer_companies: { id: "c1", account_type: "company", legal_name: "X", country_code: "BR", status: "active" } }];
    const res = await company(req("/api/account/company", body));
    expect(res.status).toBe(200);
    expect(userRpc).not.toHaveBeenCalled();
    expect(profileUpdate).toHaveBeenCalledWith({ full_name: "Maria", phone_e164: "+5511912345678" });
  });
  it("409 company_exists", async () => {
    userRpc.mockResolvedValueOnce({ data: null, error: { message: "company_already_exists" } });
    expect((await company(req("/api/account/company", body))).status).toBe(409);
  });
});

describe("POST /api/account/profile/country", () => {
  it("calls the RPC for a valid country, 400 otherwise", async () => {
    expect((await country(req("/api/account/profile/country", { country: "XX1" }))).status).toBe(400);
    expect((await country(req("/api/account/profile/country", { country: "mx" }))).status).toBe(200);
    expect(userRpc).toHaveBeenCalledWith("customer_update_country", { p_country: "MX" });
  });
  it("rejects cross-origin", async () => {
    expect((await country(req("/api/account/profile/country", { country: "MX" }, "https://evil.test"))).status).toBe(403);
  });
});
