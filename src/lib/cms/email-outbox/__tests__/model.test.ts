import { describe, expect, it } from "vitest";
import { computeWarnings, maskEmail, parseOutboxAction, parseOutboxQuery, type OutboxStats } from "../model";

const base: OutboxStats = {
  queued: 0, sent24h: 0, failed24h: 0, sentLastHour: 0, failedLastHour: 0,
  oldestQueuedAt: null, providerErrors24h: 0, hourlyBudget: 100, paused: false,
};

describe("email outbox model", () => {
  it("masks recipients", () => {
    expect(maskEmail("maria@acme.com")).toBe("m***@acme.com");
    expect(maskEmail("nope")).toBe("***");
  });
  it("computes warnings", () => {
    expect(computeWarnings(base)).toEqual([]);
    expect(computeWarnings({ ...base, queued: 201 })).toEqual([{ code: "backlog", level: "warning" }]);
    expect(computeWarnings({ ...base, failedLastHour: 6 })).toEqual([{ code: "failures", level: "warning" }]);
    expect(computeWarnings({ ...base, providerErrors24h: 1 })[0]).toEqual({ code: "provider", level: "critical" });
  });
  it("sanitizes query and actions", () => {
    const q = parseOutboxQuery(new URLSearchParams("status=bogus&template=quoted&from=x&limit=999&page=-1"));
    expect(q).toMatchObject({ status: undefined, template: "quoted", from: undefined, limit: 100, page: 1 });
    expect(parseOutboxAction({ action: "retry" })).toEqual({ ok: true, action: "retry" });
    expect(parseOutboxAction({ action: "drop" })).toEqual({ ok: false });
  });
});
