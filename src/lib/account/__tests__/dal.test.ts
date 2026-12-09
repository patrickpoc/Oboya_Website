import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T,>(f: T) => f }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT:${u}`); } }));

let user: { id: string; app_metadata?: Record<string, unknown> } | null = null;
let cms: unknown = null;
let customer: unknown = null;
const getSession = vi.fn();
let configured = true;
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => configured }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user }, error: null }), getSession },
    from: (t: string) => {
      const b: Record<string, unknown> = {};
      b.select = () => b; b.eq = () => b;
      b.maybeSingle = async () => ({ data: t === "cms_user_profiles" ? cms : customer });
      return b;
    },
  }),
}));

import { requireCustomer, requireCustomerApi } from "@/lib/account/dal.server";

beforeEach(() => { configured = true; user = null; cms = null; customer = null; getSession.mockClear(); });

describe("requireCustomer DAL", () => {
  it("anonymous -> 401 / redirect to login with next", async () => {
    expect(await requireCustomerApi()).toMatchObject({ ok: false, status: 401, error: "auth_required" });
    await expect(requireCustomer("pt-BR", "/pt-BR/checkout")).rejects.toThrow("REDIRECT:/pt-BR/account/login?next=%2Fpt-BR%2Fcheckout");
  });
  it("unconfigured/offline Supabase is anonymous (no createClient call)", async () => {
    configured = false;
    user = { id: "u9" };
    expect(await requireCustomerApi()).toMatchObject({ ok: false, status: 401 });
    await expect(requireCustomer("en")).rejects.toThrow("REDIRECT:/en/account/login");
  });
  it("staff is refused (cms profile or app_metadata)", async () => {
    user = { id: "u1" }; cms = { id: "u1" };
    expect(await requireCustomerApi()).toMatchObject({ ok: false, status: 403, error: "staff_account" });
    cms = null; user = { id: "u1", app_metadata: { account_type: "staff" } };
    expect(await requireCustomerApi()).toMatchObject({ error: "staff_account" });
    await expect(requireCustomer("en")).rejects.toThrow("error=staff_account");
  });
  it("user without customer profile -> no_profile", async () => {
    user = { id: "u2" };
    expect(await requireCustomerApi()).toMatchObject({ ok: false, error: "no_profile" });
  });
  it("active customer ok, never uses getSession", async () => {
    user = { id: "u3" };
    customer = { id: "u3", country_code: "BR", full_name: "A", phone_e164: null, job_title: null, locale: "en", status: "active", notify_order_updates: true, notify_messages: true, marketing_opt_in: false };
    const r = await requireCustomerApi();
    expect(r).toMatchObject({ ok: true, profile: { countryCode: "BR" } });
    expect(getSession).not.toHaveBeenCalled();
  });
});
