import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cms/server/require-cms-auth", () => ({
  cmsGuard: vi.fn(async () => ({ user: { id: "u1" } })),
}));
vi.mock("@/lib/supabase/admin", () => ({ isServiceRoleConfigured: () => true, createServiceClient: vi.fn() }));

import { customerRoute } from "../customers-route.server";
import { paymentsRoute } from "@/lib/cms/payments/route.server";

// Next 16 production passes a ctx whose params resolve to undefined on routes without dynamic segments.
const ctx = { params: Promise.resolve(undefined) } as unknown as { params: Promise<Record<string, string>> };

describe("route wrappers with undefined params (prod regression)", () => {
  it("customerRoute does not 500", async () => {
    const handler = vi.fn(async () => new Response("ok"));
    const res = await customerRoute("view", handler)(new Request("https://x.test/api/cms/customers"), ctx);
    expect(res.status).toBe(200);
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({ params: {} }));
  });
  it("paymentsRoute does not 500", async () => {
    const handler = vi.fn(async () => new Response("ok"));
    const res = await paymentsRoute("view", handler)(new Request("https://x.test/api/cms/payments/gateways"), ctx);
    expect(res.status).toBe(200);
  });
});
