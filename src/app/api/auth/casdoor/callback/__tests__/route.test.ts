import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const h = vi.hoisted(() => {
  class CasdoorLinkError extends Error {
    constructor(
      public readonly code: string,
      message: string,
      public readonly policyCode: string | null = null
    ) {
      super(message);
    }
  }
  return {
    CasdoorLinkError,
    cookieJar: new Map<string, string>(),
    provisionCasdoorSession: vi.fn(),
    isCustomerEmail: vi.fn(),
    requestCasdoorLink: vi.fn(),
    verifyCasdoorIdToken: vi.fn(),
    fetchCasdoorProfile: vi.fn(),
    signOut: vi.fn(),
    verifyOtp: vi.fn(),
    getUser: vi.fn(),
  };
});

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (h.cookieJar.has(name) ? { value: h.cookieJar.get(name) } : undefined),
  }),
}));
vi.mock("@/lib/cms/server/casdoor.server", () => ({
  CasdoorLinkError: h.CasdoorLinkError,
  provisionCasdoorSession: h.provisionCasdoorSession,
  requestCasdoorLink: h.requestCasdoorLink,
}));
vi.mock("@/lib/cms/server/account-identity.server", () => ({
  isCustomerEmail: h.isCustomerEmail,
}));
vi.mock("@/lib/auth/casdoor/id-token", () => ({ verifyCasdoorIdToken: h.verifyCasdoorIdToken }));
vi.mock("@/lib/auth/casdoor/profile", () => ({ fetchCasdoorProfile: h.fetchCasdoorProfile }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { signOut: h.signOut, verifyOtp: h.verifyOtp, getUser: h.getUser },
  }),
}));

const profile = { sub: "sub-1", email: "a@oboya.cc" };
const tokenFetch = vi.fn();

function callback(query = "code=abc&state=st-1") {
  return new Request(`http://localhost:3000/api/auth/casdoor/callback?${query}`);
}

function location(res: Response) {
  return new URL(res.headers.get("location") ?? "http://none").searchParams.get("error") ??
    new URL(res.headers.get("location") ?? "http://none").search;
}

describe("GET /api/auth/casdoor/callback", () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();
    const { resetInMemoryRateLimitsForTests } = await import("@/lib/security/rate-limit");
    resetInMemoryRateLimitsForTests();
    process.env.CASDOOR_CLIENT_ID = "client";
    process.env.CASDOOR_CLIENT_SECRET = "secret";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.test";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
    h.cookieJar.clear();
    h.cookieJar.set("casdoor_oauth_state", "st-1");
    h.cookieJar.set("casdoor_code_verifier", "verifier");
    h.cookieJar.set("casdoor_nonce", "nonce-1");
    h.cookieJar.set("casdoor_intent", "login");
    tokenFetch.mockResolvedValue(
      new Response(JSON.stringify({ access_token: "at", id_token: "idt" }), { status: 200 })
    );
    vi.stubGlobal("fetch", tokenFetch);
    h.isCustomerEmail.mockResolvedValue(false);
    h.verifyCasdoorIdToken.mockResolvedValue({ sub: "sub-1" });
    h.fetchCasdoorProfile.mockResolvedValue(profile);
    h.signOut.mockResolvedValue({});
    h.verifyOtp.mockResolvedValue({ error: null });
  });

  it("rejects a state mismatch before any token exchange", async () => {
    const { GET } = await import("../route");
    const res = await GET(callback("code=abc&state=forged"));
    expect(location(res)).toBe("casdoor_oauth_state");
    expect(tokenFetch).not.toHaveBeenCalled();
    expect(h.provisionCasdoorSession).not.toHaveBeenCalled();
  });

  it("passes the nonce cookie to ID token verification and stops on a mismatch", async () => {
    h.verifyCasdoorIdToken.mockRejectedValue(new Error("ID token nonce mismatch"));
    const { GET } = await import("../route");
    const res = await GET(callback());
    expect(h.verifyCasdoorIdToken).toHaveBeenCalledWith(expect.anything(), "idt", "nonce-1");
    expect(location(res)).toBe("casdoor_oauth_profile");
    expect(h.provisionCasdoorSession).not.toHaveBeenCalled();
    expect(h.verifyOtp).not.toHaveBeenCalled();
  });

  it("refuses a response without an ID token", async () => {
    tokenFetch.mockResolvedValue(new Response(JSON.stringify({ access_token: "at" }), { status: 200 }));
    const { GET } = await import("../route");
    expect(location(await GET(callback()))).toBe("casdoor_oauth_profile");
    expect(h.provisionCasdoorSession).not.toHaveBeenCalled();
  });

  it("refuses a customer e-mail before provisioning any admin session", async () => {
    h.isCustomerEmail.mockResolvedValue(true);
    const { GET } = await import("../route");
    const res = await GET(callback());
    expect(location(res)).toBe("customer_account");
    expect(h.provisionCasdoorSession).not.toHaveBeenCalled();
    expect(h.verifyOtp).not.toHaveBeenCalled();
  });

  it("opens no session while the request is pending", async () => {
    h.provisionCasdoorSession.mockRejectedValue(new h.CasdoorLinkError("pending", "wait"));
    const { GET } = await import("../route");
    const res = await GET(callback());
    expect(location(res)).toBe("casdoor_pending");
    expect(h.verifyOtp).not.toHaveBeenCalled();
    expect(h.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("sends an unbound identity with an existing email to link mode", async () => {
    h.provisionCasdoorSession.mockRejectedValue(new h.CasdoorLinkError("link_required", "link"));
    const { GET } = await import("../route");
    const res = await GET(callback());
    expect(location(res)).toBe("casdoor_link_required");
    expect(h.verifyOtp).not.toHaveBeenCalled();
  });

  it("rejects link mode when the signed-in user differs from the flow's user", async () => {
    h.cookieJar.set("casdoor_intent", "link");
    h.cookieJar.set("casdoor_link_user", "user-A");
    h.getUser.mockResolvedValue({ data: { user: { id: "user-B" } } });
    const { GET } = await import("../route");
    const res = await GET(callback());
    expect(location(res)).toBe("casdoor_oauth_session");
    expect(h.requestCasdoorLink).not.toHaveBeenCalled();
  });

  it("opens a local-scope session for an approved, bound identity", async () => {
    h.provisionCasdoorSession.mockResolvedValue({ email: "a@oboya.cc", otp: "123456", userId: "u1" });
    const { GET } = await import("../route");
    const res = await GET(callback());
    expect(res.headers.get("location")).toContain("/admin");
    expect(h.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(h.verifyOtp).toHaveBeenCalledWith({ email: "a@oboya.cc", token: "123456", type: "email" });
  });

  it("rate limits repeated callbacks per client", async () => {
    const { GET } = await import("../route");
    let last: Response | undefined;
    for (let i = 0; i < 21; i += 1) last = await GET(callback("code=abc&state=forged"));
    expect(location(last as Response)).toBe("casdoor_failed");
  });
});
