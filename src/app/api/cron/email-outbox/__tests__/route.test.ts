import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const run = vi.fn(async () => ({ claimed: 1, sent: 1, retried: 0, failed: 0 }));
vi.mock("@/lib/email/outbox.server", () => ({ runEmailOutbox: () => run() }));

const call = async (auth?: string) => {
  const { GET } = await import("../route");
  return GET(new Request("http://x/api/cron/email-outbox", { headers: auth ? { authorization: auth } : {} }));
};

beforeEach(() => { vi.stubEnv("CRON_SECRET", "c"); run.mockClear(); });

describe("GET /api/cron/email-outbox", () => {
  it("401 without the bearer and never runs the worker", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer no")).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });
  it("runs the worker with the bearer", async () => {
    const res = await call("Bearer c");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, sent: 1 });
  });
});
