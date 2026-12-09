import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true, getSupabaseEnv: () => ({ url: "u", anonKey: "k" }) }));

const eqUpdate = { select: () => ({ maybeSingle: async () => ({ data: { id: "u1" }, error: null }) }) };
const profileUpdate = vi.fn((_v: unknown) => ({ eq: () => eqUpdate }));
const userRpc = vi.fn(async (..._a: unknown[]) => ({ data: null as unknown, error: null as null | { message: string; code?: string } }));
const updateUser = vi.fn(async (..._a: unknown[]) => ({ error: null as null | { status: number } }));
const signOut = vi.fn(async () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc: userRpc, auth: { updateUser, signOut }, from: () => ({ update: profileUpdate }) }),
}));

const deleteUser = vi.fn(async (..._a: unknown[]) => ({ error: null as null | { message: string } }));
let exportedBefore = false;
vi.mock("@/lib/supabase/admin", () => ({
  isServiceRoleConfigured: () => true,
  createServiceClient: () => ({
    rpc: async () => ({ data: "none" }),
    auth: { admin: { deleteUser } },
    from: () => {
      const b: Record<string, unknown> = {};
      b.select = () => b; b.eq = () => b; b.gte = () => b;
      b.limit = async () => ({ data: exportedBefore ? [{ id: "x" }] : [] });
      b.insert = async () => ({ error: null });
      return b;
    },
  }),
}));
const enqueue = vi.fn(async (..._a: unknown[]) => ({ ok: true, queued: true }));
vi.mock("@/lib/email/enqueue.server", () => ({ enqueueEmail: (...a: unknown[]) => enqueue(...a) }));
vi.mock("@/lib/cms/server/settings.server", () => ({ readDpoEmail: async () => "dpo@example.com" }));
vi.mock("@/lib/account/privacy.server", async (orig) => ({
  ...(await orig<typeof import("@/lib/account/privacy.server")>()),
  buildExport: async () => ({ format: "x" }),
}));

let customer: unknown;
const okCustomer = (extra: Record<string, unknown> = {}) => ({
  ok: true, user: { id: "u1", email: "A@b.co", last_sign_in_at: new Date().toISOString(), ...extra },
  profile: { countryCode: "BR", locale: "pt-BR" },
});
vi.mock("@/lib/account/dal.server", () => ({ requireCustomerApi: async () => customer }));

import { resetAccountRateLimits } from "@/lib/account/api.server";
import { PRIVACY_NOTICE_VERSION } from "@/lib/security/privacy-notice";
import { POST as consents } from "../consents/route";
import { PATCH as patchProfile } from "../profile/route";
import { POST as changeEmail } from "../profile/email/route";
import { POST as exportData } from "../privacy/export/route";
import { POST as deleteAccount } from "../privacy/delete/route";
import { GET as info } from "../privacy/info/route";

const req = (path: string, body: unknown, method = "POST", origin: string | null = "http://localhost") =>
  new Request(`http://localhost${path}`, {
    method,
    headers: { "content-type": "application/json", host: "localhost", ...(origin ? { origin } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  resetAccountRateLimits();
  customer = okCustomer();
  exportedBefore = false;
});

describe("PATCH /api/account/profile", () => {
  it("origin, auth and validation", async () => {
    expect((await patchProfile(req("/api/account/profile", {}, "PATCH", "https://evil.test"))).status).toBe(403);
    customer = { ok: false, status: 401, error: "auth_required" };
    expect((await patchProfile(req("/api/account/profile", {}, "PATCH"))).status).toBe(401);
    customer = okCustomer();
    expect((await patchProfile(req("/api/account/profile", { phone: "123" }, "PATCH"))).status).toBe(400);
  });
  it("updates only validated personal columns", async () => {
    const res = await patchProfile(req("/api/account/profile", { fullName: "Ana", phone: "+5511912345678", locale: "es", marketingOptIn: true }, "PATCH"));
    expect(res.status).toBe(200);
    expect(profileUpdate).toHaveBeenCalledWith({ full_name: "Ana", phone_e164: "+5511912345678", locale: "es" });
  });
});

describe("POST /api/account/profile/email", () => {
  it("starts the secure change with a callback redirect; rejects the same address", async () => {
    expect((await changeEmail(req("/api/account/profile/email", { email: "a@b.co" }))).status).toBe(400);
    const res = await changeEmail(req("/api/account/profile/email", { email: "New@B.co" }));
    expect(res.status).toBe(200);
    expect(updateUser).toHaveBeenCalledWith({ email: "new@b.co" }, expect.objectContaining({ emailRedirectTo: expect.stringContaining("/auth/account/callback") }));
  });
});

describe("POST /api/account/consents", () => {
  it("records privacy acceptance with the server-side version, never a client one", async () => {
    const res = await consents(req("/api/account/consents", { kind: "privacy", version: "1999" }));
    expect(res.status).toBe(200);
    expect(userRpc).toHaveBeenCalledWith("customer_record_consent", expect.objectContaining({ p_kind: "privacy", p_version: PRIVACY_NOTICE_VERSION, p_granted: true }));
  });
  it("marketing needs an explicit boolean; unknown kinds are rejected", async () => {
    expect((await consents(req("/api/account/consents", { kind: "marketing" }))).status).toBe(400);
    expect((await consents(req("/api/account/consents", { kind: "terms", granted: true }))).status).toBe(400);
    expect((await consents(req("/api/account/consents", { kind: "marketing", granted: true }))).status).toBe(200);
    expect(userRpc).toHaveBeenCalledWith("customer_record_consent", expect.objectContaining({ p_kind: "marketing", p_granted: true }));
  });
});

describe("privacy export / info / delete", () => {
  it("info is public and exposes the DPO", async () => {
    const body = await (await info()).json();
    expect(body).toMatchObject({ dpoEmail: "dpo@example.com", privacyVersion: PRIVACY_NOTICE_VERSION, hosting: { region: "us-west-2" } });
  });
  it("export: attachment once, 429 inside 24 h, queues the confirmation e-mail", async () => {
    const ok = await exportData(req("/api/account/privacy/export", undefined));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-disposition")).toContain("attachment");
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ template: "exported" }));
    exportedBefore = true;
    expect((await exportData(req("/api/account/privacy/export", undefined))).status).toBe(429);
    expect((await exportData(req("/api/account/privacy/export", undefined, "POST", "https://evil.test"))).status).toBe(403);
  });
  it("delete: requires typed e-mail and a recent login before touching data", async () => {
    expect((await deleteAccount(req("/api/account/privacy/delete", { email: "other@b.co" }))).status).toBe(400);
    customer = okCustomer({ last_sign_in_at: new Date(Date.now() - 3 * 3600_000).toISOString() });
    const stale = await deleteAccount(req("/api/account/privacy/delete", { email: "a@b.co" }));
    expect(stale.status).toBe(403);
    expect(await stale.json()).toMatchObject({ error: "reauth_required" });
    expect(userRpc).not.toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
  });
  it("delete: last-owner block keeps the auth user; success removes it and signs out", async () => {
    userRpc.mockResolvedValueOnce({ data: null, error: { message: "last_owner_with_members" } });
    const blocked = await deleteAccount(req("/api/account/privacy/delete", { email: "a@b.co" }));
    expect(blocked.status).toBe(409);
    expect(deleteUser).not.toHaveBeenCalled();
    const ok = await deleteAccount(req("/api/account/privacy/delete", { email: "A@B.co" }));
    expect(ok.status).toBe(200);
    expect(userRpc).toHaveBeenCalledWith("customer_delete_account");
    expect(deleteUser).toHaveBeenCalledWith("u1");
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ template: "deleted", to: "a@b.co" }));
    expect(signOut).toHaveBeenCalled();
  });
});
