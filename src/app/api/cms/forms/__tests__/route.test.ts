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

describe("PATCH /api/cms/forms linked orders", () => {
  const patch = async (body: unknown, rows: unknown[]) => {
    vi.resetModules();
    vi.doMock("@/lib/cms/server/forms.server", () => ({
      readFormSubmissions: async () => rows,
      updateFormSubmissions: async (ids: string[]) => ids.map((id) => ({ id })),
      logFormActivities: async () => undefined,
    }));
    const { cmsGuard } = await import("@/lib/cms/server/require-cms-auth");
    vi.mocked(cmsGuard).mockResolvedValue({ user: { id: "u", name: "U" } } as never);
    const { PATCH } = await import("../route");
    return PATCH(new Request("http://x/api/cms/forms", { method: "PATCH", body: JSON.stringify(body) }));
  };

  it("rejects status changes for order-linked submissions with 409", async () => {
    const res = await patch({ id: "a", status: "replied" }, [{ id: "a", data: { customerOrderId: "o1" } }]);
    expect(res.status).toBe(409);
  });

  it("still allows non-status edits and unlinked status changes", async () => {
    expect((await patch({ id: "a", read: true }, [{ id: "a", data: { customerOrderId: "o1" } }])).status).toBe(200);
    expect((await patch({ id: "b", status: "replied" }, [{ id: "b", data: {} }])).status).toBe(200);
  });

  it("bulk status change skips linked ids, applies the rest and reports skipped", async () => {
    const res = await patch({ ids: ["a", "b"], status: "replied" }, [
      { id: "a", data: { customerOrderId: "o1" } },
      { id: "b", data: {} },
    ]);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { items: { id: string }[]; skipped: number };
    expect(json.skipped).toBe(1);
    expect(json.items.map((i) => i.id)).toEqual(["b"]);
  });
});
