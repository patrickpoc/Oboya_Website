import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const afterMock = vi.fn((cb: () => unknown) => void cb());
vi.mock("next/server", () => ({ after: (cb: () => unknown) => afterMock(cb) }));
const updates: Array<{ id: string; patch: Record<string, unknown>; neq?: [string, string] }> = [];
const batchCalls: Array<[string, ...unknown[]]> = [];
let batchRows: unknown[] = [];
vi.mock("@/lib/supabase/admin", () => ({
  isServiceRoleConfigured: () => true,
  createServiceClient: () => ({
    from: () => {
      const q: Record<string, unknown> = {
        update: (patch: Record<string, unknown>) => {
          const entry: (typeof updates)[number] = { id: "", patch };
          const chain = {
            eq: (_c: string, id: string) => {
              entry.id = id;
              updates.push(entry);
              return chain;
            },
            neq: (c: string, v: string) => {
              entry.neq = [c, v];
              return chain;
            },
            then: (res: (v: unknown) => unknown) => res({ error: null }),
          };
          return chain;
        },
        select: () => q,
      };
      for (const m of ["eq", "lt", "order", "limit"]) {
        q[m] = (...a: unknown[]) => {
          batchCalls.push([m, ...a]);
          return m === "limit" ? Promise.resolve({ data: batchRows, error: null }) : q;
        };
      }
      return q;
    },
  }),
}));

const sub = {
  id: "sub-1",
  type: "contact" as const,
  createdAt: "2026-11-30T10:00:00+00:00",
  data: {
    firstName: "A", lastName: "B", email: "a@b.co", countryCode: "BR", countryName: "Brazil",
    subject: "s", message: "m", privacyNoticeVersion: "v1", acceptedAt: "x", meta: {},
  },
};
const fetchMock = vi.fn();

async function load() {
  return import("../forward.server");
}

beforeEach(() => {
  updates.length = 0;
  batchCalls.length = 0;
  batchRows = [];
  fetchMock.mockReset();
  afterMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("CRM_INBOUND_URL", "https://crm.example.com/api/inbound/leads");
  vi.stubEnv("INBOUND_LEADS_SECRET", "s".repeat(32));
});

describe("forwardSubmission", () => {
  it("marks skipped without fetch when not configured", async () => {
    vi.stubEnv("CRM_INBOUND_URL", "");
    const { forwardSubmission } = await load();
    expect(await forwardSubmission(sub)).toBe("skipped");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(updates[0].patch).toMatchObject({ crm_sync_status: "skipped", crm_last_error: "not_configured" });
  });

  it("sends signed request and marks sent", async () => {
    fetchMock.mockResolvedValue({ status: 201 });
    const { forwardSubmission } = await load();
    expect(await forwardSubmission(sub)).toBe("sent");
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers["Idempotency-Key"]).toBe("sub-1");
    expect(init.headers["X-Oboya-Signature"]).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
    expect(init.redirect).toBe("manual");
    expect(updates[0].patch).toMatchObject({ crm_sync_status: "sent", crm_sync_attempts: 1, crm_last_error: null });
  });

  it("retries identical body for 429/503 and fails at max attempts", async () => {
    fetchMock.mockResolvedValue({ status: 503 });
    const { forwardSubmission } = await load();
    expect(await forwardSubmission(sub)).toBe("retry");
    expect(await forwardSubmission(sub, { attempts: 1 })).toBe("retry");
    expect(fetchMock.mock.calls[0][1].body).toBe(fetchMock.mock.calls[1][1].body);
    expect(updates[0].patch).toMatchObject({ crm_sync_status: "pending", crm_sync_attempts: 1, crm_last_error: "http_503" });
    expect(await forwardSubmission(sub, { attempts: 7 })).toBe("failed");
    expect(updates[2].patch).toMatchObject({ crm_sync_status: "failed", crm_last_error: "max_attempts:http_503" });
    fetchMock.mockResolvedValue({ status: 429 });
    expect(await forwardSubmission(sub)).toBe("retry");
  });

  it("fails on 4xx and network errors retry", async () => {
    fetchMock.mockResolvedValueOnce({ status: 400 });
    const { forwardSubmission } = await load();
    expect(await forwardSubmission(sub)).toBe("failed");
    expect(updates[0].patch).toMatchObject({ crm_sync_status: "failed", crm_last_error: "http_400" });
    fetchMock.mockRejectedValueOnce(new Error("boom"));
    expect(await forwardSubmission(sub)).toBe("retry");
    expect(updates[1].patch).toMatchObject({ crm_last_error: "network" });
  });

  it("fails without fetch when privacy is not recorded", async () => {
    const { forwardSubmission } = await load();
    const r = await forwardSubmission({ ...sub, data: { ...sub.data, acceptedAt: "" } });
    expect(r).toBe("failed");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(updates[0].patch).toMatchObject({ crm_last_error: "privacy_not_recorded" });
  });
});

describe("scheduleCrmForward", () => {
  it("never throws", async () => {
    afterMock.mockImplementationOnce(() => {
      throw new Error("outside request scope");
    });
    const { scheduleCrmForward } = await load();
    expect(() => scheduleCrmForward(sub)).not.toThrow();
  });
});

describe("never regresses sent", () => {
  it("guards non-sent patches with neq(sent) and not the sent patch", async () => {
    const { forwardSubmission } = await load();
    fetchMock.mockResolvedValueOnce({ status: 503 });
    await forwardSubmission(sub);
    fetchMock.mockResolvedValueOnce({ status: 201 });
    await forwardSubmission(sub);
    expect(updates[0].neq).toEqual(["crm_sync_status", "sent"]);
    expect(updates[1].neq).toBeUndefined();
  });

  it("treats a short secret as not configured", async () => {
    vi.stubEnv("INBOUND_LEADS_SECRET", "short");
    const { forwardSubmission } = await load();
    expect(await forwardSubmission(sub)).toBe("skipped");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("syncPendingCrmBatch", () => {
  it("selects pending rows older than 5 minutes, limit 25", async () => {
    batchRows = [{ id: "r1", type: "contact", data: sub.data, created_at: sub.createdAt, crm_sync_attempts: 0 }];
    fetchMock.mockResolvedValue({ status: 201 });
    const { syncPendingCrmBatch } = await load();
    const before = Date.now();
    const r = await syncPendingCrmBatch({ limit: 25, maxAttempts: 8 });
    expect(r).toEqual({ processed: 1, sent: 1, retried: 0, failed: 0 });
    expect(batchCalls).toContainEqual(["eq", "crm_sync_status", "pending"]);
    expect(batchCalls).toContainEqual(["limit", 25]);
    const lt = batchCalls.find((c) => c[0] === "lt")!;
    const cutoff = Date.parse(lt[2] as string);
    expect(before - cutoff).toBeGreaterThanOrEqual(5 * 60 * 1000 - 50);
    expect(before - cutoff).toBeLessThan(5 * 60 * 1000 + 5000);
  });
});
