import { describe, expect, it, vi } from "vitest";
import messages from "../../../../messages/en/emails.json";
import { processOutbox, type OutboxStore, type WorkerDeps } from "../worker";
import { EmailSendError, type OutboxRow } from "../types";

const row = (id: string, o: Partial<OutboxRow> = {}): OutboxRow => ({
  id, to_email: `${id}@b.co`, to_user_id: null, template: "rfqReceived", locale: "en",
  params: { reference: id }, priority: 2, attempts: 1, created_at: "", ...o,
});

function setup(rows: OutboxRow[], over: Partial<WorkerDeps> = {}, sent = 0) {
  const store: OutboxStore = {
    sentSince: vi.fn(async () => sent),
    claim: vi.fn(async (n: number) => rows.slice(0, n)),
    markSent: vi.fn(async () => {}),
    markFailed: vi.fn(async () => {}),
  };
  const send = vi.fn(async () => ({ id: "m1" }));
  const deps: WorkerDeps = {
    store, provider: { name: "log", send }, isPaused: async () => false,
    loadMessages: async () => messages, dpoEmail: async () => "d@x.com", from: "n@x.com",
    now: () => new Date("2026-01-01T00:00:00Z"), budget: { hourly: 100, burst: 2 }, ...over,
  };
  return { store, send, deps };
}

describe("processOutbox", () => {
  it("does nothing when paused or unconfigured", async () => {
    const a = setup([row("1")], { isPaused: async () => true });
    expect((await processOutbox(a.deps)).skipped).toBe("paused");
    const b = setup([row("1")], { provider: null });
    expect((await processOutbox(b.deps)).skipped).toBe("not_configured");
    expect(a.store.claim).not.toHaveBeenCalled();
    expect(b.store.claim).not.toHaveBeenCalled();
  });
  it("respects burst and hourly budget", async () => {
    const a = setup([row("1"), row("2"), row("3")]);
    const r = await processOutbox(a.deps);
    expect(a.store.claim).toHaveBeenCalledWith(2);
    expect(r.sent).toBe(2);
    const b = setup([row("1")], {}, 100);
    expect((await processOutbox(b.deps)).skipped).toBe("budget");
    expect(b.store.claim).not.toHaveBeenCalled();
  });
  it("schedules retry with backoff and fails after max attempts", async () => {
    const a = setup([row("1", { attempts: 3 })]);
    a.send.mockRejectedValueOnce(new EmailSendError("timeout"));
    await processOutbox(a.deps);
    expect(a.store.markFailed).toHaveBeenCalledWith(["1"], {
      status: "queued", nextAt: new Date("2026-01-01T00:30:00Z"), error: "timeout",
    });
    const b = setup([row("1", { attempts: 6 })]);
    b.send.mockRejectedValueOnce(new EmailSendError("timeout"));
    expect((await processOutbox(b.deps)).failed).toBe(1);
  });
  it("sends grouped events as one digest", async () => {
    const a = setup([row("1", { template: "message", to_email: "a@b.co", params: { reference: "R" } }), row("2", { template: "quoted", to_email: "a@b.co", params: { reference: "R" } })], { budget: { hourly: 100, burst: 5 } });
    const r = await processOutbox(a.deps);
    expect(a.send).toHaveBeenCalledTimes(1);
    expect(a.store.markSent).toHaveBeenCalledWith(["1", "2"], { provider: "log", messageId: "m1" });
    expect(r.sent).toBe(1);
  });
  it("stops on smtp auth failure and requeues the rest", async () => {
    const a = setup([row("1"), row("2")]);
    a.send.mockRejectedValueOnce(new EmailSendError("smtp_auth"));
    await processOutbox(a.deps);
    expect(a.send).toHaveBeenCalledTimes(1);
    expect(a.store.markFailed).toHaveBeenCalledTimes(2);
  });
});
