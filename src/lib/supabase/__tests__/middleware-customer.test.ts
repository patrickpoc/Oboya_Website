import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

let currentUser: Record<string, unknown> | null = null;
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: currentUser } }) } }),
}));
vi.mock("@/lib/supabase/env", () => ({ getSupabaseEnv: () => ({ url: "https://x.supabase.co", anonKey: "k" }) }));

import { updateSession } from "@/lib/supabase/middleware";

const req = (path: string, cookie?: string) =>
  new NextRequest(`https://shop.test${path}`, { headers: cookie ? { cookie } : {} });
const loc = (r: Response) => r.headers.get("location");

describe("updateSession customer separation", () => {
  beforeEach(() => { currentUser = null; });

  it("redirects customers away from /admin to /{locale}/account", async () => {
    currentUser = { app_metadata: { account_type: "customer" } };
    expect(loc(await updateSession(req("/admin/dashboard")))).toBe("https://shop.test/en/account");
    expect(loc(await updateSession(req("/admin/users", "NEXT_LOCALE=pt-BR")))).toBe("https://shop.test/pt-BR/account");
    expect(loc(await updateSession(req("/admin/dashboard", "NEXT_LOCALE=evil")))).toBe("https://shop.test/en/account");
  });

  it("keeps admin login reachable for customers and the auth callback", async () => {
    currentUser = { app_metadata: { account_type: "customer" } };
    expect(loc(await updateSession(req("/admin/login")))).toBeNull();
    expect(loc(await updateSession(req("/auth/callback")))).toBeNull();
  });

  it("does not affect staff: dashboard, must_change_password, login redirect", async () => {
    currentUser = { app_metadata: { account_type: "staff" } };
    expect(loc(await updateSession(req("/admin/dashboard")))).toBeNull();
    expect(loc(await updateSession(req("/admin/login")))).toBe("https://shop.test/admin/dashboard");
    currentUser = { app_metadata: { must_change_password: true } };
    expect(loc(await updateSession(req("/admin/dashboard")))).toBe("https://shop.test/admin/change-password");
  });

  it("still sends anonymous visitors to admin login", async () => {
    expect(loc(await updateSession(req("/admin/dashboard")))).toContain("/admin/login?next=");
    expect(loc(await updateSession(req("/admin/login")))).toBeNull();
  });
});
