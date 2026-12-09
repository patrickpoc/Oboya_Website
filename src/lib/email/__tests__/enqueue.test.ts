import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

let recent: { template: string }[] = [];
const insert = vi.fn(async (..._a: unknown[]) => ({ error: null as null | { code: string } }));
vi.mock("@/lib/supabase/admin", () => ({
  isServiceRoleConfigured: () => true,
  createServiceClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ gte: () => ({ limit: async () => ({ data: recent, error: null }) }) }) }),
      insert,
    }),
  }),
}));

import { enqueueEmail } from "../enqueue.server";

beforeEach(() => {
  recent = [];
  insert.mockClear();
  vi.stubEnv("CUSTOMER_NOTIFY_STAFF_EMAIL", "sales@oboya.test");
});

describe("enqueueEmail hourly caps", () => {
  it("queues under the caps", async () => {
    expect(await enqueueEmail({ to: "a@b.co", template: "rfqReceived" })).toEqual({ ok: true, queued: true });
  });
  it("caps invites per recipient and overall volume", async () => {
    recent = Array.from({ length: 3 }, () => ({ template: "invite" }));
    expect(await enqueueEmail({ to: "a@b.co", template: "invite" })).toEqual({ ok: false, error: "rate_limited" });
    recent = Array.from({ length: 12 }, (_, i) => ({ template: `t${i}` }));
    expect(await enqueueEmail({ to: "a@b.co", template: "message" })).toEqual({ ok: false, error: "rate_limited" });
    expect(insert).not.toHaveBeenCalled();
  });
  it("does not throttle the staff inbox like a customer", async () => {
    recent = Array.from({ length: 30 }, () => ({ template: "message" }));
    expect(await enqueueEmail({ to: "sales@oboya.test", template: "message" })).toEqual({ ok: true, queued: true });
  });
});
