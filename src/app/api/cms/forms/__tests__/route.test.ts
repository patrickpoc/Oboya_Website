import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const add = vi.fn(async () => ({ id: "sub-1", type: "contact", data: {}, createdAt: "t" }));
vi.mock("@/lib/cms/server/forms.server", () => ({ addFormSubmissionDurable: add }));
const schedule = vi.fn();
vi.mock("@/lib/crm/forward.server", () => ({ scheduleCrmForward: (s: unknown) => schedule(s) }));
vi.mock("@/lib/security/rate-limit", () => ({ assertFormRateLimit: async () => ({ ok: true }) }));
vi.mock("@/lib/cms/server/require-cms-auth", () => ({ cmsGuard: vi.fn() }));
vi.mock("@/lib/cms/server/quote-items.server", () => ({ withQuoteItemImages: vi.fn() }));
vi.mock("@/lib/supabase/env", () => ({ isSupabaseConfigured: () => false }));
vi.mock("@/lib/supabase/admin", () => ({ isServiceRoleConfigured: () => false }));

const post = async () => {
  const { POST } = await import("../route");
  return POST(
    new Request("http://x/api/cms/forms", {
      method: "POST",
      body: JSON.stringify({
        type: "contact", firstName: "A", lastName: "B", email: "a@example.com",
        countryCode: "BR", subject: "s", message: "m", privacyAccepted: true,
      }),
    })
  );
};

beforeEach(() => {
  schedule.mockReset();
});

describe("POST /api/cms/forms CRM forwarding", () => {
  it("schedules forwarding and keeps the response", async () => {
    const res = await post();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, id: "sub-1" });
    expect(schedule).toHaveBeenCalledWith(expect.objectContaining({ id: "sub-1" }));
  });

  it("still responds 200 when scheduleCrmForward throws", async () => {
    schedule.mockImplementation(() => {
      throw new Error("boom");
    });
    const res = await post();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, id: "sub-1" });
  });
});
