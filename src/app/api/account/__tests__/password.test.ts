import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true, getSupabaseEnv: () => ({ url: "u", anonKey: "k" }) }));
vi.mock("@/lib/supabase/admin", () => ({ isServiceRoleConfigured: () => true }));

const flags = { password: true, google: false, microsoft: false };
vi.mock("@/lib/account/authFlags.server", () => ({ getAccountAuthFlags: () => flags }));

let pwProblem: string | null = null;
vi.mock("@/lib/account/password.server", () => ({ checkPassword: async () => pwProblem }));

type Res = { data: { user: unknown; session: unknown }; error: null | { status: number; message: string } };
const signUp = vi.fn(async (..._a: unknown[]): Promise<Res> => ({ data: { user: { id: "u1" }, session: null }, error: null }));
const signInWithPassword = vi.fn(async (..._a: unknown[]): Promise<Res> => ({ data: { user: null, session: null }, error: { status: 400, message: "Invalid login credentials" } }));
const resetPasswordForEmail = vi.fn(async (..._a: unknown[]) => ({ error: null }));
const updateUser = vi.fn(async (..._a: unknown[]) => ({ error: null as null | { status: number } }));
const signOut = vi.fn(async (..._a: unknown[]) => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signUp, signInWithPassword, resetPasswordForEmail, updateUser, signOut } }),
}));

const bootstrap = vi.fn(async (..._a: unknown[]): Promise<unknown> => ({ ok: true, created: true, linked: 0 }));
vi.mock("@/lib/account/bootstrap.server", async (orig) => ({ ...(await orig<typeof import("@/lib/account/bootstrap.server")>()), bootstrapCustomer: (...a: unknown[]) => bootstrap(...a) }));
let customer: unknown = { ok: true, user: { id: "u1" }, profile: {} };
vi.mock("@/lib/account/dal.server", () => ({ requireCustomerApi: async () => customer }));

import { resetAccountRateLimits } from "@/lib/account/api.server";
import { POST as signUpRoute } from "../auth/password/sign-up/route";
import { POST as signInRoute } from "../auth/password/sign-in/route";
import { POST as resetRoute } from "../auth/password/reset/route";
import { POST as changeRoute } from "../auth/password/change/route";

const req = (path: string, body: unknown, origin: string | null = "http://localhost") =>
  new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", host: "localhost", ...(origin ? { origin } : {}) },
    body: JSON.stringify(body),
  });
const good = { email: "a@b.co", password: "a-long-enough-password" };

beforeEach(() => {
  vi.clearAllMocks();
  resetAccountRateLimits();
  flags.password = true;
  pwProblem = null;
  customer = { ok: true, user: { id: "u1" }, profile: {} };
});

describe("password routes with flag off (S19)", () => {
  it.each([
    ["sign-up", signUpRoute], ["sign-in", signInRoute], ["reset", resetRoute], ["change", changeRoute],
  ] as const)("%s answers 404 and never touches Supabase", async (name, route) => {
    flags.password = false;
    const res = await route(req(`/api/account/auth/password/${name}`, good));
    expect(res.status).toBe(404);
    expect(signUp).not.toHaveBeenCalled();
    expect(signInWithPassword).not.toHaveBeenCalled();
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
    expect(updateUser).not.toHaveBeenCalled();
  });
});

describe("password routes with flag on", () => {
  it("rejects cross-origin (S9)", async () => {
    expect((await signInRoute(req("/x", good, "https://evil.com"))).status).toBe(403);
  });

  it("sign-up: breached/short password gets a specific error and no account call", async () => {
    pwProblem = "breached";
    const res = await signUpRoute(req("/x", good));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "weakPassword", reason: "breached" });
    expect(signUp).not.toHaveBeenCalled();
  });

  it("sign-up is enumeration-safe: same answer for new and existing e-mail", async () => {
    const a = await signUpRoute(req("/x", good));
    signUp.mockResolvedValueOnce({ data: { user: null, session: null }, error: { status: 422, message: "User already registered" } });
    const b = await signUpRoute(req("/x", { ...good, email: "c@d.co" }));
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(await a.json()).toEqual({ ok: true, confirm: true });
    expect(await b.json()).toEqual({ ok: true, confirm: true });
    expect(bootstrap).not.toHaveBeenCalled();
  });

  it("sign-up that returns a session (auto-confirm) is signed out, 503, never bootstrapped", async () => {
    signUp.mockResolvedValueOnce({ data: { user: { id: "u1" }, session: {} }, error: null });
    const res = await signUpRoute(req("/x", { ...good, country: "br", locale: "pt-BR" }));
    expect(res.status).toBe(503);
    expect(signOut).toHaveBeenCalled();
    expect(bootstrap).not.toHaveBeenCalled();
  });

  it("sign-in: one generic 401 for any failure", async () => {
    const res = await signInRoute(req("/x", good));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "invalid" });
    expect((await signInRoute(req("/x", { email: "bad", password: "x" }))).status).toBe(401);
  });

  it("sign-in success bootstraps; staff is signed out with 409", async () => {
    signInWithPassword.mockResolvedValue({ data: { user: { id: "u1", user_metadata: { country: "BR" } }, session: {} }, error: null });
    expect((await signInRoute(req("/x", good))).status).toBe(200);
    bootstrap.mockResolvedValueOnce({ ok: false, status: 409, error: "staff_account" });
    expect((await signInRoute(req("/x", good))).status).toBe(409);
    expect(signOut).toHaveBeenCalled();
  });

  it("sign-in is rate limited per e-mail", async () => {
    let last = 0;
    for (let i = 0; i < 9; i++) last = (await signInRoute(req("/x", good))).status;
    expect(last).toBe(429);
  });

  it("reset always answers ok", async () => {
    const res = await resetRoute(req("/x", { email: "nobody@x.co", locale: "es" }));
    expect(await res.json()).toEqual({ ok: true });
    expect(resetPasswordForEmail.mock.calls[0][1]).toMatchObject({
      redirectTo: "http://localhost/auth/account/callback?next=%2Fes%2Faccount%2Fprofile%2Fsecurity",
    });
  });

  it("change requires a customer and a strong password", async () => {
    customer = { ok: false, status: 401, error: "auth_required" };
    expect((await changeRoute(req("/x", { password: "a-long-enough-password" }))).status).toBe(401);
    customer = { ok: true, user: { id: "u1", last_sign_in_at: new Date().toISOString() }, profile: {} };
    pwProblem = "tooShort";
    expect((await changeRoute(req("/x", { password: "x" }))).status).toBe(400);
    expect(updateUser).not.toHaveBeenCalled();
    pwProblem = null;
    expect((await changeRoute(req("/x", { password: "a-long-enough-password" }))).status).toBe(200);
    expect(updateUser).toHaveBeenCalledWith({ password: "a-long-enough-password" });
    expect(signOut).toHaveBeenCalledWith({ scope: "others" });
  });

  it("change needs a recent login", async () => {
    customer = { ok: true, user: { id: "u1", last_sign_in_at: "2020-01-01T00:00:00Z" }, profile: {} };
    const res = await changeRoute(req("/x", { password: "a-long-enough-password" }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "reauth_required" });
    expect(updateUser).not.toHaveBeenCalled();
  });
});
