import { describe, expect, it } from "vitest";
import { parseRefundBody } from "../refund";

const ID = "11111111-1111-4111-8111-111111111111";

describe("parseRefundBody", () => {
  it("requires a uuid attempt and treats a missing amount as full", () => {
    expect(parseRefundBody({ attemptId: "x" }).ok).toBe(false);
    expect(parseRefundBody({ attemptId: ID, requestId: ID })).toEqual({ ok: true, value: { attemptId: ID, requestId: ID, amount: null, reason: null } });
    expect(parseRefundBody({ attemptId: ID, requestId: "nope" }).ok).toBe(false);
    const generated = parseRefundBody({ attemptId: ID });
    expect(generated.ok && generated.value.requestId).toMatch(/^[0-9a-f-]{36}$/);
  });
  it("rejects zero, negative, NaN and sub-cent amounts, and long reasons", () => {
    for (const amount of [0, -5, "abc", 10.005, 1e12]) expect(parseRefundBody({ attemptId: ID, amount }).ok).toBe(false);
    expect(parseRefundBody({ attemptId: ID, reason: "x".repeat(501) }).ok).toBe(false);
    expect(parseRefundBody({ attemptId: ID, amount: "10.50", reason: " late " })).toMatchObject({ ok: true, value: { amount: 10.5, reason: "late" } });
  });
});
