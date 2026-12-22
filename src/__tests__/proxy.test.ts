import { describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const updateSession = vi.fn(async (_req: NextRequest, headers: Headers) => NextResponse.next({ request: { headers } }));
const intl = vi.fn((_req: NextRequest) => NextResponse.next());
vi.mock("next-intl/middleware", () => ({ default: () => (r: NextRequest) => intl(r) }));
vi.mock("@/i18n/routing", () => ({ routing: {} }));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/supabase/middleware", () => ({ updateSession: (r: NextRequest, h: Headers) => updateSession(r, h) }));
vi.mock("@/lib/supabase/customer-session", () => ({ isCustomerPath: () => false, refreshCustomerSession: vi.fn() }));
vi.mock("@/lib/security/runtime", () => ({ isHostedRuntime: () => false }));
vi.mock("@/lib/shop/listing-redirects", () => ({ legacyCategoryRedirect: () => null, pageParamRedirect: () => null }));

import { config, proxy } from "../proxy";

describe("proxy", () => {
  it("matcher lists /admin and /auth explicitly", () => {
    expect(config.matcher).toContain("/admin/:path*");
    expect(config.matcher).toContain("/auth/:path*");
  });

  it("overwrites a forged x-admin-pathname on admin routes", async () => {
    await proxy(new NextRequest("http://localhost/admin/orders", { headers: { "x-admin-pathname": "/admin/forged" } }));
    expect(updateSession.mock.calls.at(-1)![1].get("x-admin-pathname")).toBe("/admin/orders");
  });

  it("strips a forged x-admin-pathname on non-admin routes", async () => {
    updateSession.mockClear();
    const res = await proxy(new NextRequest("http://localhost/auth/callback", { headers: { "x-admin-pathname": "/admin/x" } }));
    expect(updateSession.mock.calls.at(-1)![1].has("x-admin-pathname")).toBe(false);
    expect(res).toBeDefined();
  });

  it("sets x-account-pathname (with query) for account pages and strips a forged one elsewhere", async () => {
    await proxy(new NextRequest("http://localhost/en/account/orders/1?a=b", { headers: { "x-account-pathname": "/evil" } }));
    expect(intl.mock.calls.at(-1)![0].headers.get("x-account-pathname")).toBe("/en/account/orders/1?a=b");
    await proxy(new NextRequest("http://localhost/en/shop", { headers: { "x-account-pathname": "/evil" } }));
    expect(intl.mock.calls.at(-1)![0].headers.has("x-account-pathname")).toBe(false);
  });
});
