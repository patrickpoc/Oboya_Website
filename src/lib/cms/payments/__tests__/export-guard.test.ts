import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cms/server/require-cms-auth", () => ({ cmsGuard: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ isServiceRoleConfigured: () => true, createServiceClient: vi.fn() }));
vi.mock("@/lib/security/auth-rate-limit.server", () => ({ authRateLimited: vi.fn(async () => false) }));

import { exportGuard } from "../route.server";

const user = { id: "u1" } as never;
const req = (headers: Record<string, string>) => new Request("https://x.test/api/cms/orders/export", { headers });

describe("exportGuard", () => {
  it("allows same-origin Sec-Fetch-Site", async () => {
    expect(await exportGuard(req({ "sec-fetch-site": "same-origin" }), user)).toBeNull();
  });
  it("rejects cross-site", async () => {
    expect((await exportGuard(req({ "sec-fetch-site": "cross-site" }), user))?.status).toBe(403);
  });
  it("without Sec-Fetch-Site: allows same-origin Origin/Referer, rejects otherwise", async () => {
    expect(await exportGuard(req({ origin: "https://x.test" }), user)).toBeNull();
    expect(await exportGuard(req({ referer: "https://x.test/admin/orders" }), user)).toBeNull();
    expect((await exportGuard(req({ origin: "https://evil.test" }), user))?.status).toBe(403);
    expect((await exportGuard(req({}), user))?.status).toBe(403);
  });
});
