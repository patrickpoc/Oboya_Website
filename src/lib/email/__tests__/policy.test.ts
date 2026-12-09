import { describe, expect, it } from "vitest";
import {
  BACKOFF_MS, MAX_ATTEMPTS, groupForDigest, nextAttempt, readBudget, remainingSlots, windowDedupeKey,
} from "../policy";
import type { OutboxRow } from "../types";

const row = (o: Partial<OutboxRow>): OutboxRow => ({
  id: "1", to_email: "a@b.co", to_user_id: null, template: "message", locale: "en",
  params: { reference: "R1" }, priority: 3, attempts: 1, created_at: "", ...o,
});

describe("budget", () => {
  it("defaults and clamps", () => {
    expect(readBudget({})).toEqual({ hourly: 100, burst: 20 });
    expect(readBudget({ EMAIL_HOURLY_BUDGET: "x", EMAIL_BURST_MAX: "-4" })).toEqual({ hourly: 100, burst: 20 });
    expect(readBudget({ EMAIL_HOURLY_BUDGET: "1000", EMAIL_BURST_MAX: "500" })).toEqual({ hourly: 1000, burst: 100 });
  });
  it("limits slots by burst and remaining hourly budget", () => {
    const b = { hourly: 100, burst: 20 };
    expect(remainingSlots(0, b)).toBe(20);
    expect(remainingSlots(90, b)).toBe(10);
    expect(remainingSlots(100, b)).toBe(0);
    expect(remainingSlots(150, b)).toBe(0);
  });
});

describe("backoff", () => {
  const now = new Date("2026-01-01T00:00:00Z");
  it("follows 1m, 5m, 30m, 2h then fails at max attempts", () => {
    const delays = [1, 2, 3, 4, 5].map((n) => {
      const r = nextAttempt(n, now);
      return r.status === "queued" ? r.at.getTime() - now.getTime() : -1;
    });
    expect(delays).toEqual(BACKOFF_MS);
    expect(nextAttempt(MAX_ATTEMPTS, now).status).toBe("failed");
  });
  it("permanent errors fail immediately", () => {
    expect(nextAttempt(1, now, true).status).toBe("failed");
  });
});

describe("dedupe and digest", () => {
  it("window key is stable inside the window", () => {
    const a = windowDedupeKey("m:1", new Date("2026-01-01T00:01:00Z"));
    expect(windowDedupeKey("m:1", new Date("2026-01-01T00:09:00Z"))).toBe(a);
    expect(windowDedupeKey("m:1", new Date("2026-01-01T00:11:00Z"))).not.toBe(a);
  });
  it("groups same recipient and reference only", () => {
    const { singles, digests } = groupForDigest([
      row({ id: "1" }), row({ id: "2", template: "quoted" }),
      row({ id: "3", params: { reference: "R2" } }),
      row({ id: "4", to_email: "z@b.co" }),
      row({ id: "5", template: "invite" }),
    ]);
    expect(digests.map((g) => g.map((r) => r.id))).toEqual([["1", "2"]]);
    expect(singles.map((r) => r.id).sort()).toEqual(["3", "4", "5"]);
  });
});
