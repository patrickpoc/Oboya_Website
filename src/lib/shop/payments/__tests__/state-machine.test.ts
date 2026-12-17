import { describe, expect, it } from "vitest";
import { ATTEMPT_RANK, isStaleTransition, mapMpStatus } from "../state-machine";
import type { AttemptStatus } from "../types";

describe("mapMpStatus", () => {
  it("maps provider statuses", () => {
    expect(mapMpStatus({ status: "approved", transaction_amount: 100 })).toBe("approved");
    for (const status of ["pending", "in_process", "authorized"]) expect(mapMpStatus({ status })).toBe("pending");
    expect(mapMpStatus({ status: "rejected" })).toBe("rejected");
    expect(mapMpStatus({ status: "cancelled", status_detail: "expired" })).toBe("expired");
    expect(mapMpStatus({ status: "cancelled", status_detail: "by_collector" })).toBe("cancelled");
    expect(mapMpStatus({ status: "refunded" })).toBe("refunded");
    expect(mapMpStatus({ status: "charged_back" })).toBe("charged_back");
    expect(mapMpStatus({ status: "in_mediation" })).toBe("in_mediation");
    expect(mapMpStatus({ status: "weird" })).toBeNull();
  });

  it("tells partial from full refund on an approved payment", () => {
    expect(mapMpStatus({ status: "approved", transaction_amount: 100, transaction_amount_refunded: 30 })).toBe("partially_refunded");
    expect(mapMpStatus({ status: "approved", transaction_amount: 100, transaction_amount_refunded: 100 })).toBe("refunded");
  });
});

describe("isStaleTransition", () => {
  it("is monotonic", () => {
    expect(isStaleTransition("pending", "approved")).toBe(false);
    expect(isStaleTransition("approved", "pending")).toBe(true);
    expect(isStaleTransition("refunded", "approved")).toBe(true);
    expect(isStaleTransition("approved", "approved")).toBe(false);
    expect(isStaleTransition("rejected", "expired")).toBe(false);
    expect(isStaleTransition("expired", "rejected")).toBe(true);
    expect(isStaleTransition("rejected", "pending")).toBe(false);
    expect(isStaleTransition("pending", "rejected")).toBe(false);
    expect(isStaleTransition("expired", "cancelled")).toBe(true);
    expect(isStaleTransition("rejected", "approved")).toBe(false);
  });

  it("ranks every status", () => {
    const all: AttemptStatus[] = ["created", "redirected", "pending", "rejected", "expired", "cancelled", "approved", "in_mediation", "partially_refunded", "refunded", "charged_back"];
    for (const s of all) expect(typeof ATTEMPT_RANK[s]).toBe("number");
  });
});
