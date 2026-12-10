import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const signInWithPassword = vi.fn();
const updateUser = vi.fn();
let metadata: Record<string, unknown> = {};
let userMetadata: Record<string, unknown> = {};
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: "u1", email: "a@oboya.cc", user_metadata: userMetadata, app_metadata: metadata } } }),
      signInWithPassword,
      updateUser,
    },
  }),
}));
const clearMustChangePassword = vi.fn();
vi.mock("@/lib/cms/server/users.server", () => ({ clearMustChangePassword }));

function post(body: Record<string, unknown>) {
  return new Request("http://localhost/api/cms/me/change-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/cms/me/change-password", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
    signInWithPassword.mockResolvedValue({ error: null });
    updateUser.mockResolvedValue({ error: null });
    metadata = {};
    userMetadata = {};
  });

  it("requires and verifies the current password for ordinary accounts", async () => {
    const { POST } = await import("../route");
    expect((await POST(post({ password: "new-password-1" }))).status).toBe(400);

    const res = await POST(post({ password: "new-password-1", currentPassword: "old-password" }));
    expect(res.status).toBe(200);
    expect(signInWithPassword).toHaveBeenCalledWith({ email: "a@oboya.cc", password: "old-password", options: { captchaToken: undefined } });
    expect(updateUser).toHaveBeenCalledWith({ password: "new-password-1" });
  });

  it("forwards the Turnstile token and maps a captcha failure", async () => {
    const { POST } = await import("../route");
    signInWithPassword.mockResolvedValueOnce({ error: { code: "captcha_failed", message: "captcha protection" } });
    const res = await POST(post({ password: "new-password-1", currentPassword: "old-password", captchaToken: "tok" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "captcha" });
    expect(signInWithPassword).toHaveBeenCalledWith({ email: "a@oboya.cc", password: "old-password", options: { captchaToken: "tok" } });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("rejects a wrong current password", async () => {
    signInWithPassword.mockResolvedValue({ error: { message: "invalid" } });
    const { POST } = await import("../route");
    const res = await POST(post({ password: "new-password-1", currentPassword: "wrong" }));
    expect(res.status).toBe(400);
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("lets a Casdoor-created account without a password set its first one", async () => {
    metadata = { casdoor_created: true };
    const { POST } = await import("../route");
    const res = await POST(post({ password: "first-password-1" }));
    expect(res.status).toBe(200);
    expect(signInWithPassword).not.toHaveBeenCalled();
    expect(clearMustChangePassword).toHaveBeenCalledWith("u1");
  });

  it("requires the current password once a Casdoor account has one", async () => {
    metadata = { casdoor_created: true, has_password: true };
    const { POST } = await import("../route");
    expect((await POST(post({ password: "next-password-1" }))).status).toBe(400);
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("does not trust user-writable user_metadata to skip the current password", async () => {
    userMetadata = { casdoor_created: true };
    const { POST } = await import("../route");
    expect((await POST(post({ password: "first-password-1" }))).status).toBe(400);
    expect(signInWithPassword).not.toHaveBeenCalled();
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("does not let user_metadata.has_password override app_metadata", async () => {
    metadata = { casdoor_created: true };
    userMetadata = { has_password: true };
    const { POST } = await import("../route");
    expect((await POST(post({ password: "first-password-1" }))).status).toBe(200);
  });
});
