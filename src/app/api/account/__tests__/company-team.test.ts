import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true, getSupabaseEnv: () => ({ url: "u", anonKey: "k" }) }));

type Rows = Record<string, unknown>[];
type Result = { data: unknown; error: { code?: string; message: string } | null };
let tables: Record<string, Rows> = {};
let queues: Record<string, Result[]> = {};
const calls: Array<{ table: string; op: string; args: unknown[] }> = [];
function builder(table: string) {
  const b: Record<string, unknown> = {};
  const chain = (op: string) => (...args: unknown[]) => {
    calls.push({ table, op, args });
    return b;
  };
  for (const k of ["select", "eq", "neq", "is", "in", "order", "limit", "insert", "update", "delete"]) b[k] = chain(k);
  const next = (): Result => queues[table]?.shift() ?? { data: tables[table]?.[0] ?? null, error: null };
  b.maybeSingle = async () => next();
  b.single = async () => next();
  b.then = (resolve: (v: unknown) => void) => resolve({ data: tables[table] ?? [], error: null });
  return b;
}
const userRpc = vi.fn(async (..._a: unknown[]): Promise<Result> => ({ data: "invite-id", error: null }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: builder, rpc: userRpc }) }));
vi.mock("@/lib/supabase/admin", () => ({
  isServiceRoleConfigured: () => true,
  createServiceClient: () => ({ from: builder, auth: { admin: { getUserById: async () => ({ data: { user: null } }) } } }),
}));
const enqueueEmail = vi.fn(async (..._a: unknown[]) => ({ ok: true, queued: true }));
vi.mock("@/lib/email/enqueue.server", () => ({ enqueueEmail: (...a: unknown[]) => enqueueEmail(...a) }));

let customer: unknown;
vi.mock("@/lib/account/dal.server", () => ({ requireCustomerApi: async () => customer }));

import { resetAccountRateLimits } from "@/lib/account/api.server";
import { PATCH as patchCompany } from "../company/[id]/route";
import { POST as postAddress } from "../addresses/route";
import { DELETE as deleteAddress } from "../addresses/[id]/route";
import { POST as invite } from "../team/invites/route";
import { DELETE as revoke } from "../team/invites/[id]/route";
import { PATCH as patchMember, DELETE as removeMember } from "../team/members/[userId]/route";
import { POST as accept } from "../team/accept/route";

const COMPANY = "44444444-4444-4444-8444-444444444444";
const OTHER = "55555555-5555-4555-8555-555555555555";
const ME = "66666666-6666-4666-8666-666666666666";
const TOKEN = "A".repeat(43);

const req = (path: string, body?: unknown, method = "POST", origin: string | null = "http://localhost") =>
  new Request(`http://localhost${path}`, {
    method,
    headers: { "content-type": "application/json", host: "localhost", "x-real-ip": "203.0.113.9", ...(origin ? { origin } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const company = (over: Record<string, unknown> = {}) => ({
  id: COMPANY, account_type: "company", legal_name: "ACME Ltda", country_code: "BR", status: "active", registration: {}, ...over,
});
const asRole = (role: string, companyOver: Record<string, unknown> = {}) => {
  tables.company_members = [{ role, customer_companies: company(companyOver) }];
};
const params = <T extends Record<string, string>>(p: T) => ({ params: Promise.resolve(p) });
const VALID_ADDRESS = { kind: "billing", line1: "Rua A, 10", city: "Sao Paulo", stateCode: "SP", postalCode: "01310100", district: "Centro" };

beforeEach(() => {
  vi.clearAllMocks();
  resetAccountRateLimits();
  calls.length = 0;
  tables = { customer_addresses: [] };
  queues = {};
  customer = { ok: true, user: { id: ME, email: "me@acme.com" }, profile: { id: ME, countryCode: "BR", fullName: "Me", phoneE164: "+5511999990000", locale: "pt-BR" } };
  userRpc.mockImplementation(async () => ({ data: "invite-id", error: null }));
});

describe("PATCH /api/account/company/[id]", () => {
  it("rejects missing origin, anonymous and non-managers", async () => {
    asRole("owner");
    expect((await patchCompany(req(`/api/account/company/${COMPANY}`, {}, "PATCH", null), params({ id: COMPANY }))).status).toBe(403);
    customer = { ok: false, status: 401, error: "auth_required" };
    expect((await patchCompany(req(`/api/account/company/${COMPANY}`, {}, "PATCH"), params({ id: COMPANY }))).status).toBe(401);
    customer = { ok: true, user: { id: ME }, profile: { countryCode: "BR" } };
    for (const role of ["buyer", "viewer"]) {
      asRole(role);
      expect((await patchCompany(req(`/api/account/company/${COMPANY}`, { accountType: "company", legalName: "X" }, "PATCH"), params({ id: COMPANY }))).status).toBe(403);
    }
  });
  it("validates the tax document with the country rule on the server", async () => {
    asRole("owner");
    const res = await patchCompany(req(`/api/account/company/${COMPANY}`, { accountType: "company", legalName: "ACME", documents: { cnpj: "11.222.333/0001-82" } }, "PATCH"), params({ id: COMPANY }));
    expect(res.status).toBe(400);
    expect((await res.json()).fields).toContain("document:cnpj");
    expect(calls.some((c) => c.op === "update")).toBe(false);
  });
  it("saves a normalized CNPJ and returns completeness", async () => {
    asRole("admin");
    queues.customer_companies = [{ data: { id: COMPANY }, error: null }];
    const res = await patchCompany(req(`/api/account/company/${COMPANY}`, { accountType: "company", legalName: " ACME ", documents: { cnpj: "11.222.333/0001-81" } }, "PATCH"), params({ id: COMPANY }));
    expect(res.status).toBe(200);
    const update = calls.find((c) => c.table === "customer_companies" && c.op === "update")!.args[0] as Record<string, unknown>;
    expect(update).toMatchObject({ legal_name: "ACME", tax_id: "11222333000181", tax_id_type: "cnpj" });
    expect((await res.json()).completeness.missing).toContain("billingAddress");
  });
  it("maps a duplicate tax id to a generic validation error (audited) and never trusts another company id", async () => {
    asRole("owner");
    queues.customer_companies = [{ data: null, error: { code: "23505", message: "dup" } }];
    const body = { accountType: "company", legalName: "ACME", documents: { cnpj: "11222333000181" } };
    const res = await patchCompany(req(`/api/account/company/${COMPANY}`, body, "PATCH"), params({ id: COMPANY }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "validation", fields: ["document"] });
    expect(calls.some((c) => c.table === "customer_audit_log" && JSON.stringify(c.args).includes("company.tax_id_conflict"))).toBe(true);
    expect((await patchCompany(req(`/api/account/company/${OTHER}`, body, "PATCH"), params({ id: OTHER }))).status).toBe(403);
  });
});

describe("addresses", () => {
  it("viewers cannot write; invalid CEP/state are rejected", async () => {
    asRole("viewer");
    expect((await postAddress(req("/api/account/addresses", VALID_ADDRESS))).status).toBe(403);
    asRole("buyer");
    const res = await postAddress(req("/api/account/addresses", { ...VALID_ADDRESS, postalCode: "123", stateCode: "ZZ" }));
    expect(res.status).toBe(400);
    expect((await res.json()).fields).toEqual(expect.arrayContaining(["postalCode", "stateCode"]));
  });
  it("buyers add an address; CEP is normalized and the first billing becomes default", async () => {
    asRole("buyer");
    queues.customer_addresses = [{ data: { id: OTHER, company_id: COMPANY, kind: "billing", line1: "Rua A, 10", city: "Sao Paulo", country_code: "BR" }, error: null }];
    const res = await postAddress(req("/api/account/addresses", VALID_ADDRESS));
    expect(res.status).toBe(201);
    const insert = calls.find((c) => c.table === "customer_addresses" && c.op === "insert")!.args[0] as Record<string, unknown>;
    expect(insert).toMatchObject({ postal_code: "01310-100", company_id: COMPANY, country_code: "BR", is_default_billing: true, is_default_shipping: false });
  });
  it("delete requires a uuid and a 404 for another company's address", async () => {
    asRole("owner");
    expect((await deleteAddress(req("/api/account/addresses/x", undefined, "DELETE"), params({ id: "x" }))).status).toBe(404);
    queues.customer_addresses = [{ data: null, error: null }];
    expect((await deleteAddress(req(`/api/account/addresses/${OTHER}`, undefined, "DELETE"), params({ id: OTHER }))).status).toBe(404);
  });
});

describe("team invites", () => {
  it("only owners/admins invite; admins cannot create owners", async () => {
    asRole("buyer");
    expect((await invite(req("/api/account/team/invites", { email: "a@b.co", role: "viewer" }))).status).toBe(403);
    asRole("admin");
    expect((await invite(req("/api/account/team/invites", { email: "a@b.co", role: "owner" }))).status).toBe(403);
    expect(userRpc).not.toHaveBeenCalled();
  });
  it("individual accounts have no team", async () => {
    asRole("owner", { account_type: "individual" });
    expect((await invite(req("/api/account/team/invites", { email: "a@b.co", role: "buyer" }))).status).toBe(409);
  });
  it("hashes the token, queues the invite e-mail and never returns the token", async () => {
    asRole("owner");
    const res = await invite(req("/api/account/team/invites", { email: " New@Acme.com ", role: "buyer" }));
    expect(res.status).toBe(201);
    expect(JSON.stringify(await res.json())).not.toMatch(/token/i);
    const args = userRpc.mock.calls[0][1] as { p_email: string; p_role: string; p_token_hash: string; p_company: string };
    expect(args).toMatchObject({ p_email: "new@acme.com", p_role: "buyer", p_company: COMPANY });
    const mail = enqueueEmail.mock.calls[0][0] as { to: string; template: string; params: { path: string } };
    expect(mail).toMatchObject({ to: "new@acme.com", template: "invite" });
    const token = mail.params.path.split("/").pop()!;
    expect(createHash("sha256").update(token).digest("hex")).toBe(args.p_token_hash);
  });
  it("rate limits invites per user (10/hour) and validates e-mail", async () => {
    asRole("owner");
    expect((await invite(req("/api/account/team/invites", { email: "nope", role: "buyer" }))).status).toBe(400);
    for (let i = 0; i < 10; i++) expect((await invite(req("/api/account/team/invites", { email: `u${i}@acme.com`, role: "buyer" }))).status).toBe(201);
    expect((await invite(req("/api/account/team/invites", { email: "u11@acme.com", role: "buyer" }))).status).toBe(429);
  });
  it("revokes a pending invite", async () => {
    asRole("owner");
    queues.company_invites = [{ data: { id: OTHER, email: "a@b.co", role: "buyer" }, error: null }];
    expect((await revoke(req(`/api/account/team/invites/${OTHER}`, undefined, "DELETE"), params({ id: OTHER }))).status).toBe(200);
    expect(calls.some((c) => c.table === "company_invites" && c.op === "delete")).toBe(true);
  });
});

describe("team members", () => {
  const member = (role: string) => ({ data: { role }, error: null });
  it("cannot change or remove yourself; admins cannot touch owners", async () => {
    asRole("owner");
    expect((await patchMember(req(`/api/account/team/members/${ME}`, { role: "viewer" }, "PATCH"), params({ userId: ME }))).status).toBe(403);
    asRole("admin");
    queues.company_members = [{ data: { role: "admin", customer_companies: company() }, error: null }, member("owner")];
    expect((await patchMember(req(`/api/account/team/members/${OTHER}`, { role: "buyer" }, "PATCH"), params({ userId: OTHER }))).status).toBe(403);
    queues.company_members = [{ data: { role: "admin", customer_companies: company() }, error: null }, member("buyer")];
    expect((await patchMember(req(`/api/account/team/members/${OTHER}`, { role: "owner" }, "PATCH"), params({ userId: OTHER }))).status).toBe(403);
  });
  it("surfaces the last-owner protection as 409", async () => {
    asRole("owner");
    queues.company_members = [
      { data: { role: "owner", customer_companies: company() }, error: null }, member("owner"),
      { data: null, error: { code: "P0001", message: "last_owner" } },
    ];
    const res = await removeMember(req(`/api/account/team/members/${OTHER}`, undefined, "DELETE"), params({ userId: OTHER }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("last_owner");
  });
  it("owner changes a role", async () => {
    asRole("owner");
    queues.company_members = [
      { data: { role: "owner", customer_companies: company() }, error: null }, member("buyer"), { data: { user_id: OTHER }, error: null },
    ];
    expect((await patchMember(req(`/api/account/team/members/${OTHER}`, { role: "admin" }, "PATCH"), params({ userId: OTHER }))).status).toBe(200);
    expect(calls.find((c) => c.op === "update")!.args[0]).toEqual({ role: "admin" });
  });
});

describe("POST /api/account/team/accept", () => {
  const inviteRow = (over: Record<string, unknown> = {}) => ({
    email: "me@acme.com", role: "buyer", expires_at: new Date(Date.now() + 86_400_000).toISOString(), accepted_at: null,
    customer_companies: { legal_name: "ACME", trade_name: null }, ...over,
  });
  it("gives clear errors for invalid, mismatched, expired and used invites", async () => {
    const cases: Array<[Record<string, unknown> | null, string]> = [
      [null, "invite_invalid"],
      [inviteRow({ email: "other@acme.com" }), "invite_mismatch"],
      [inviteRow({ expires_at: new Date(Date.now() - 1000).toISOString() }), "invite_expired"],
      [inviteRow({ accepted_at: new Date().toISOString() }), "invite_used"],
    ];
    for (const [row, error] of cases) {
      queues.company_invites = [{ data: row, error: null }];
      const res = await accept(req("/api/account/team/accept", { token: TOKEN }));
      expect((await res.json()).error).toBe(error);
    }
    expect(userRpc).not.toHaveBeenCalled();
  });
  it("accepts with the hashed token", async () => {
    queues.company_invites = [{ data: inviteRow(), error: null }];
    userRpc.mockImplementationOnce(async () => ({ data: COMPANY, error: null }));
    const res = await accept(req("/api/account/team/accept", { token: TOKEN }));
    expect(res.status).toBe(200);
    expect(userRpc).toHaveBeenCalledWith("customer_accept_invite", { p_token_hash: createHash("sha256").update(TOKEN).digest("hex") });
  });
  it("rejects malformed tokens before touching the database", async () => {
    expect((await accept(req("/api/account/team/accept", { token: "short" }))).status).toBe(400);
  });
});
