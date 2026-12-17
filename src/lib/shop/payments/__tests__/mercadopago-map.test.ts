import { describe, expect, it } from "vitest";
import { checkPaymentMatchesAttempt, isAllowedMpRedirectUrl, toApplyEventPayload } from "../mercadopago-map";

const attempt = { id: "att", order_id: "o1", amount: "199.90", currency: "BRL" };
const payment = { id: 55, status: "approved", external_reference: "o1", transaction_amount: 199.9, currency_id: "BRL", metadata: { attempt_id: "att" } };

describe("checkPaymentMatchesAttempt", () => {
  it("passes a matching payment", () => expect(checkPaymentMatchesAttempt(payment, attempt)).toBeNull());
  it("rejects a payment from another attempt of the same order", () => {
    expect(checkPaymentMatchesAttempt({ ...payment, metadata: { attempt_id: "other" } }, attempt)).toBe("attempt_mismatch");
    expect(checkPaymentMatchesAttempt({ ...payment, metadata: null }, attempt)).toBe("attempt_mismatch");
  });
  it("flags reference, amount and currency mismatches", () => {
    expect(checkPaymentMatchesAttempt({ ...payment, external_reference: "o2" }, attempt)).toBe("external_reference_mismatch");
    expect(checkPaymentMatchesAttempt({ ...payment, transaction_amount: 1 }, attempt)).toBe("amount_mismatch");
    expect(checkPaymentMatchesAttempt({ ...payment, currency_id: "ARS" }, attempt)).toBe("currency_mismatch");
  });
});

describe("toApplyEventPayload", () => {
  it("keeps fees and net but never payer data", () => {
    const p = toApplyEventPayload("att", {
      ...payment,
      payment_method_id: "visa",
      installments: 3,
      fee_details: [{ type: "mercadopago_fee", amount: 8.5, fee_payer: "collector" }],
      transaction_details: { net_received_amount: 191.4 },
      // @ts-expect-error payer must be dropped even if present
      payer: { email: "x@y.z" },
    });
    expect(p).toMatchObject({ status: "approved", provider_payment_id: "55", fee_amount: 8.5, net_amount: 191.4, installments: 3 });
    expect(JSON.stringify(p)).not.toContain("x@y.z");
  });
  it("returns null for unknown statuses", () => expect(toApplyEventPayload("a", { ...payment, status: "?" })).toBeNull());
});

describe("isAllowedMpRedirectUrl", () => {
  it("accepts Mercado Pago checkout and sandbox hosts", () => {
    expect(isAllowedMpRedirectUrl("https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=1")).toBe(true);
    expect(isAllowedMpRedirectUrl("https://sandbox.mercadopago.com.br/checkout/v1/redirect?pref_id=1")).toBe(true);
    expect(isAllowedMpRedirectUrl("https://www.mercadopago.cl/checkout")).toBe(true);
  });
  it("rejects look-alikes, http and credentials", () => {
    expect(isAllowedMpRedirectUrl("https://mercadopago.com.evil.io/x")).toBe(false);
    expect(isAllowedMpRedirectUrl("https://evilmercadopago.com/x")).toBe(false);
    expect(isAllowedMpRedirectUrl("http://www.mercadopago.com/x")).toBe(false);
    expect(isAllowedMpRedirectUrl("https://a:b@www.mercadopago.com/x")).toBe(false);
    expect(isAllowedMpRedirectUrl("javascript:alert(1)")).toBe(false);
  });
});
