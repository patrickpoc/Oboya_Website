import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true, getSupabaseEnv: () => ({ url: "u", anonKey: "k" }) }));
const updateUserById = vi.fn(async (..._a: unknown[]) => ({ error: null }));
vi.mock("@/lib/supabase/admin", () => ({
  isServiceRoleConfigured: () => true,
  createServiceClient: () => ({ auth: { admin: { updateUserById } } }),
}));

const flags = { password: true, google: false, microsoft: false };
vi.mock("@/lib/account/authFlags.server", () => ({ getAccountAuthFlags: () => flags }));

let pwProblem: string | null = null;
vi.mock("@/lib/account/password.server", () => ({ checkPassword: async () => pwProblem }));

type Res = { data: { user: unknown; session: unknown }; error: null | { status: number; message: string } };
const signInWithPassword = vi.fn(async (..._a: unknown[]): Promise<Res> => ({ data: { user: null, session: null }, error: { status: 400, message: "Invalid login credentials" } }));
const updateUser = vi.fn(async (..._a: unknown[]) => ({ error: null as null | { status: number } }));
const signOut = vi.fn(async (..._a: unknown[]) => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signInWithPassword, updateUser, signOut } }),
}));

const bootstrap = vi.fn(async (..._a: unknown[]): Promise<unknown> => ({ ok: true, created: true, linked: 0 }));
vi.mock("@/lib/account/bootstrap.server", async (orig) => ({ ...(await orig<typeof import("@/lib/account/bootstrap.server")>()), bootstrapCustomer: (...a: unknown[]) => bootstrap(...a) }));
let customer: unknown = { ok: true, user: { id: "u1" }, profile: {} };
vi.mock("@/lib/account/dal.server", () => ({ requireCustomerApi: async () => customer }));

import { resetAccountRateLimits } from "@/lib/account/api.server";
import { POST as signInRoute } from "../auth/password/sign-in/route";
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
    ["sign-in", signInRoute], ["change", changeRoute],
  ] as const)("%s answers 404 and never touches Supabase", async (name, route) => {
    flags.password = false;
    const res = await route(req(`/api/account/auth/password/${name}`, good));
    expect(res.status).toBe(404);
    expect(signInWithPassword).not.toHaveBeenCalled();
    expect(updateUser).not.toHaveBeenCalled();
  });
});

describe("password routes with flag on", () => {
  it("rejects cross-origin (S9)", async () => {
    expect((await signInRoute(req("/x", good, "https://evil.com"))).status).toBe(403);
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

  it("sign-in marks has_password server-side (app_metadata) once", async () => {
    signInWithPassword.mockResolvedValue({ data: { user: { id: "u1", app_metadata: { account_type: "customer" } }, session: {} }, error: null });
    await signInRoute(req("/x", good));
    expect(updateUserById).toHaveBeenCalledWith("u1", { app_metadata: { account_type: "customer", has_password: true } });
    updateUserById.mockClear();
    signInWithPassword.mockResolvedValue({ data: { user: { id: "u1", app_metadata: { has_password: true } }, session: {} }, error: null });
    await signInRoute(req("/x", good));
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("sign-in forwards the Turnstile token to Supabase CAPTCHA and requires it on hosting", async () => {
    signInWithPassword.mockResolvedValue({ data: { user: { id: "u1", app_metadata: { has_password: true } }, session: {} }, error: null });
    await signInRoute(req("/x", { ...good, captchaToken: "tok" }));
    expect(signInWithPassword).toHaveBeenCalledWith({ email: "a@b.co", password: good.password, options: { captchaToken: "tok" } });
    vi.stubEnv("VERCEL", "1");
    signInWithPassword.mockClear();
    const res = await signInRoute(req("/x", good));
    vi.unstubAllEnvs();
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "captcha" });
    expect(signInWithPassword).not.toHaveBeenCalled();
    signInWithPassword.mockResolvedValueOnce({ data: { user: null, session: null }, error: { status: 400, message: "captcha protection: request disallowed (captcha_failed)" } });
    expect((await signInRoute(req("/x", { ...good, captchaToken: "bad" }))).status).toBe(400);
  });

  it("sign-in is rate limited per e-mail", async () => {
    let last = 0;
    for (let i = 0; i < 9; i++) last = (await signInRoute(req("/x", good))).status;
    expect(last).toBe(429);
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
    expect(updateUserById).toHaveBeenCalledWith("u1", { app_metadata: { has_password: true } });
  });

  it("change needs a recent login", async () => {
    customer = { ok: true, user: { id: "u1", last_sign_in_at: "2020-01-01T00:00:00Z" }, profile: {} };
    const res = await changeRoute(req("/x", { password: "a-long-enough-password" }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "reauth_required" });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("change requires and verifies the current password when one exists", async () => {
    const fresh = new Date().toISOString();
    customer = { ok: true, user: { id: "u1", email: "a@b.co", last_sign_in_at: fresh, app_metadata: { has_password: true } }, profile: {} };
    const next = "a-long-enough-password";
    const noCurrent = await changeRoute(req("/x", { password: next }));
    expect(noCurrent.status).toBe(400);
    expect(await noCurrent.json()).toMatchObject({ error: "current_required" });
    signInWithPassword.mockResolvedValueOnce({ data: { user: null, session: null }, error: { status: 400, message: "Invalid login credentials" } });
    const wrong = await changeRoute(req("/x", { password: next, currentPassword: "nope" }));
    expect(await wrong.json()).toMatchObject({ error: "current_incorrect" });
    expect(updateUser).not.toHaveBeenCalled();
    signInWithPassword.mockResolvedValueOnce({ data: { user: {}, session: {} }, error: null });
    expect((await changeRoute(req("/x", { password: next, currentPassword: "right" }))).status).toBe(200);
    expect(updateUser).toHaveBeenCalledWith({ password: next });
  });
});
