import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/admin", () => ({ isServiceRoleConfigured: () => true }));
const flags = { password: false, google: false, microsoft: false };
vi.mock("@/lib/account/authFlags.server", () => ({ getAccountAuthFlags: () => flags }));

let user: Record<string, unknown> | null = null;
const exchange = vi.fn(async () => ({ error: null as null | object }));
const signOut = vi.fn(async (..._a: unknown[]) => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { exchangeCodeForSession: exchange, getUser: async () => ({ data: { user } }), signOut } }),
}));
const bootstrap = vi.fn(async (..._a: unknown[]): Promise<unknown> => ({ ok: true, created: true, linked: 0 }));
vi.mock("@/lib/account/bootstrap.server", async (orig) => ({ ...(await orig<typeof import("@/lib/account/bootstrap.server")>()), bootstrapCustomer: (...a: unknown[]) => bootstrap(...a) }));

import { GET } from "../route";

const call = (qs = "code=abc&next=/en/shop") => GET(new Request(`http://localhost/auth/account/callback?${qs}`));
const loc = (r: Response) => r.headers.get("location");

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(flags, { password: false, google: false, microsoft: false });
  user = { id: "u1", email: "a@b.co", app_metadata: { provider: "google" }, user_metadata: { email_verified: true } };
});

describe("account callback (OAuth bootstrap)", () => {
  it("flag off: Google session is signed out, no bootstrap (S19)", async () => {
    const r = await call();
    expect(loc(r)).toBe("http://localhost/en/account/login?error=auth");
    expect(signOut).toHaveBeenCalled();
    expect(bootstrap).not.toHaveBeenCalled();
  });

  it("flag on: bootstraps first-time Google user and redirects to safe next", async () => {
    flags.google = true;
    const r = await call();
    expect(loc(r)).toBe("http://localhost/en/shop");
    expect(bootstrap).toHaveBeenCalledTimes(1);
    expect(bootstrap.mock.calls[0][2]).toMatchObject({ country: "US", locale: "en" });
  });

  it("flag on: Microsoft (azure) follows its own flag", async () => {
    user = { ...user, app_metadata: { provider: "azure" }, identities: [{ provider: "azure", identity_data: { xms_edov: true } }] };
    flags.google = true;
    expect(loc(await call())).toContain("error=auth");
    flags.microsoft = true;
    expect(loc(await call())).toBe("http://localhost/en/shop");
  });

  it("unverified provider e-mail is refused", async () => {
    flags.google = true;
    user = { ...user, user_metadata: { email_verified: false } };
    expect(loc(await call())).toContain("error=auth");
    expect(bootstrap).not.toHaveBeenCalled();
  });

  it("Microsoft: user_metadata.email_verified is not enough, xms_edov is required", async () => {
    flags.microsoft = true;
    user = { id: "u1", email: "a@b.co", app_metadata: { provider: "azure" }, user_metadata: { email_verified: true }, identities: [{ provider: "azure", identity_data: {} }] };
    expect(loc(await call())).toContain("error=auth");
    expect(bootstrap).not.toHaveBeenCalled();
  });

  it("confirmed e-mail change revokes the other sessions", async () => {
    flags.google = true;
    await call("code=abc&type=email_change&next=/en/account/profile");
    expect(signOut).toHaveBeenCalledWith({ scope: "others" });
  });

  it("staff e-mail: signed out and sent to the staff notice", async () => {
    flags.google = true;
    bootstrap.mockResolvedValueOnce({ ok: false, status: 409, error: "staff_account" });
    expect(loc(await call())).toBe("http://localhost/en/account/login?error=staff_account");
    expect(signOut).toHaveBeenCalled();
  });

  it("open redirect in next falls back to the account home", async () => {
    flags.google = true;
    expect(loc(await call("code=abc&next=https://evil.com"))).toBe("http://localhost/en/account");
  });

  it("password-provider sessions (sign-up confirm, reset) bootstrap without any OAuth flag", async () => {
    user = { ...user, app_metadata: { provider: "email" }, user_metadata: { country: "BR" } };
    expect(loc(await call())).toBe("http://localhost/en/shop");
    expect(bootstrap.mock.calls[0][2]).toMatchObject({ country: "BR" });
  });
});
