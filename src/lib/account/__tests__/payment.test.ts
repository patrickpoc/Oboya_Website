import { describe, expect, it } from "vitest";
import { methodKind, paymentAction, paymentReference, type PaymentAttemptSummary } from "@/lib/account/payment";

const att = (o: Partial<PaymentAttemptSummary>): PaymentAttemptSummary => ({
  id: "11111111-2222-3333-4444-555555555555", attemptNo: 1, status: "pending", paymentType: null, paymentMethodId: null, expiresAt: null, approvedAt: null, ...o,
});
const NOW = Date.parse("2026-12-17T12:00:00Z");

describe("paymentAction", () => {
  it("only applies to awaiting_payment", () => {
    expect(paymentAction("paid", [att({ status: "approved" })], NOW)).toEqual({ kind: "none" });
    expect(paymentAction("quoted", [], NOW)).toEqual({ kind: "none" });
  });
  it("retries without attempts or when the last one failed/expired", () => {
    expect(paymentAction("awaiting_payment", [], NOW)).toEqual({ kind: "retry" });
    expect(paymentAction("awaiting_payment", [att({ status: "rejected" })], NOW)).toEqual({ kind: "retry" });
    expect(paymentAction("awaiting_payment", [att({ status: "cancelled" })], NOW)).toEqual({ kind: "retry" });
  });
  it("uses the highest attempt number", () => {
    const list = [att({ id: "a", attemptNo: 2, status: "pending" }), att({ id: "b", attemptNo: 1, status: "rejected" })];
    expect(paymentAction("awaiting_payment", list, NOW)).toEqual({ kind: "view", attemptId: "a" });
  });
  it("links to the return page while pending and retries once the open attempt lapsed", () => {
    expect(paymentAction("awaiting_payment", [att({ expiresAt: "2026-12-18T00:00:00Z" })], NOW)).toEqual({ kind: "view", attemptId: att({}).id });
    expect(paymentAction("awaiting_payment", [att({ expiresAt: "2026-12-17T00:00:00Z" })], NOW)).toEqual({ kind: "retry" });
  });
});

describe("methodKind", () => {
  it("maps Mercado Pago types", () => {
    expect(methodKind(att({ paymentMethodId: "pix", paymentType: "bank_transfer" }))).toBe("pix");
    expect(methodKind(att({ paymentType: "ticket", paymentMethodId: "bolbradesco" }))).toBe("boleto");
    expect(methodKind(att({ paymentType: "credit_card", paymentMethodId: "visa" }))).toBe("card");
    expect(methodKind(att({}))).toBeNull();
    expect(methodKind(null)).toBeNull();
  });
});

describe("paymentReference", () => {
  it("is short and uppercase", () => expect(paymentReference(att({}).id)).toBe("11111111"));
});
