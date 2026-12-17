import { describe, expect, it } from "vitest";
import { errorKey, intentSignature, isRetryable, keepKeyAfterFailure, resolveIntentKey, isVisibleReason, pollDelayMs, returnView, toPayableLines } from "../payment-ui";

describe("payment-ui", () => {
  it("maps attempt status to return view", () => {
    expect(returnView("approved")).toBe("approved");
    expect(returnView("pending")).toBe("pending");
    expect(returnView("rejected")).toBe("failed");
    expect(returnView("cancelled")).toBe("expired");
    expect(returnView("charged_back")).toBe("refunded");
    expect(returnView("created")).toBe("processing");
    expect(returnView("redirected")).toBe("processing");
    expect(returnView("anything-else")).toBe("processing");
  });
  it("retry only after failed/expired", () => {
    expect(isRetryable("failed")).toBe(true);
    expect(isRetryable("expired")).toBe(true);
    expect(isRetryable("approved")).toBe(false);
  });
  it("polling stops after 60s of processing, pending keeps polling", () => {
    expect(pollDelayMs("processing", 1000)).toBe(2000);
    expect(pollDelayMs("processing", 61_000)).toBeNull();
    expect(pollDelayMs("pending", 500_000)).toBe(10_000);
    expect(pollDelayMs("approved", 0)).toBeNull();
  });
  it("hides non-actionable reasons", () => {
    expect(isVisibleReason("quote_in_cart")).toBe(true);
    expect(isVisibleReason("disabled")).toBe(false);
    expect(isVisibleReason("market_not_supported")).toBe(false);
  });
  it("maps api errors", () => {
    expect(errorKey(409, "insufficient_stock")).toBe("stock");
    expect(errorKey(502, "gateway_error")).toBe("gateway");
    expect(errorKey(429, undefined)).toBe("rate");
    expect(errorKey(500, undefined)).toBe("generic");
  });
  it("keeps only payable fields", () => {
    const [line] = toPayableLines([
      { productId: "p", variantId: null, sku: "S", quantity: 2, sample: false, saleMode: "stock", unitPrice: 5 },
    ]);
    expect(line).toEqual({ productId: "p", variantId: null, sku: "S", quantity: 2, sample: false, saleMode: "stock", unitPrice: 5 });
  });
});

describe("idempotency key lifecycle", () => {
  const a = [{ productId: "p1", variantId: null, quantity: 2 }];
  it("keeps the key for the same cart and mints a new one when lines change", () => {
    let n = 0;
    const gen = () => `k${++n}`;
    const sig = intentSignature(a, "BRL");
    const k1 = resolveIntentKey(null, sig, gen);
    expect(resolveIntentKey(k1, sig, gen)).toBe(k1);
    const k2 = resolveIntentKey(k1, intentSignature([{ ...a[0], quantity: 3 }], "BRL"), gen);
    expect(k2.key).toBe("k2");
    expect(intentSignature(a, "USD")).not.toBe(sig);
  });
  it("is order independent", () => {
    const b = [{ productId: "p2", quantity: 1 }];
    expect(intentSignature([...a, ...b], "BRL")).toBe(intentSignature([...b, ...a], "BRL"));
  });
  it("keeps the key on transient failures and drops it on definitive ones", () => {
    expect(keepKeyAfterFailure(null, undefined)).toBe(true);
    expect(keepKeyAfterFailure(409, "payment_in_progress")).toBe(true);
    expect(keepKeyAfterFailure(429, "too_many_open_attempts")).toBe(true);
    expect(keepKeyAfterFailure(409, "insufficient_stock")).toBe(false);
    expect(keepKeyAfterFailure(502, "gateway_error")).toBe(false);
    expect(keepKeyAfterFailure(400, undefined)).toBe(false);
  });
  it("maps new errors", () => {
    expect(errorKey(409, "payment_in_progress")).toBe("inProgress");
    expect(errorKey(429, "too_many_open_attempts")).toBe("tooManyAttempts");
    expect(errorKey(409, "already_paid")).toBe("alreadyPaid");
    expect(errorKey(429, undefined)).toBe("rate");
  });
});

import { classifyPayResponse } from "@/components/checkout/payment-ui";

describe("classifyPayResponse", () => {
  it("redirects only to https urls", () => {
    expect(classifyPayResponse(200, { redirectUrl: "https://www.mercadopago.com.br/x" })).toEqual({ kind: "redirect", url: "https://www.mercadopago.com.br/x" });
    expect(classifyPayResponse(200, { redirectUrl: "https://evil.test/x" }).kind).toBe("error");
    expect(classifyPayResponse(200, { redirectUrl: "http://www.mercadopago.com.br/x" }).kind).toBe("error");
  });
  it("maps 409 test_confirmation_required to the confirm step", () => {
    expect(classifyPayResponse(409, { error: "test_confirmation_required" })).toEqual({ kind: "testConfirm" });
  });
  it("maps errors and key retention", () => {
    expect(classifyPayResponse(409, { error: "insufficient_stock" })).toEqual({ kind: "error", key: "stock", keepKey: false });
    expect(classifyPayResponse(429, {})).toEqual({ kind: "error", key: "rate", keepKey: true });
  });
});
