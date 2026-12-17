import { describe, expect, it } from "vitest";
import { getPaymentEligibility } from "../eligibility";
import type { PayableLine } from "../types";

const line = (over: Partial<PayableLine> = {}): PayableLine => ({
  productId: "p1", sku: "p1", quantity: 1, saleMode: "stock", unitPrice: 10, ...over,
});
const gateways = [{ country: "BR", currency: "BRL" }];
const ok = { countryCode: "BR", currency: "BRL", gateways };

describe("getPaymentEligibility", () => {
  it("allows a priced BRL cart in a supported market", () => {
    expect(getPaymentEligibility({ ...ok, lines: [line()] })).toEqual({ eligible: true });
  });
  it("blocks quote, sample and unpriced lines", () => {
    expect(getPaymentEligibility({ ...ok, lines: [line(), line({ saleMode: "quote", unitPrice: null })] })).toEqual({ eligible: false, reason: "quote_in_cart" });
    expect(getPaymentEligibility({ ...ok, lines: [line({ sample: true, unitPrice: null })] })).toEqual({ eligible: false, reason: "sample_in_cart" });
    expect(getPaymentEligibility({ ...ok, lines: [line({ unitPrice: 0 })] })).toEqual({ eligible: false, reason: "unpriced_line" });
    expect(getPaymentEligibility({ ...ok, lines: [] })).toEqual({ eligible: false, reason: "unpriced_line" });
  });
  it("checks market and currency before the cart content", () => {
    const quote = line({ saleMode: "quote", unitPrice: null });
    expect(getPaymentEligibility({ ...ok, countryCode: "US", lines: [quote] })).toEqual({ eligible: false, reason: "market_not_supported" });
    expect(getPaymentEligibility({ ...ok, currency: "USD", lines: [quote] })).toEqual({ eligible: false, reason: "currency_mismatch" });
  });
  it("reports market and currency problems", () => {
    expect(getPaymentEligibility({ ...ok, currency: "USD", lines: [line()] })).toEqual({ eligible: false, reason: "currency_mismatch" });
    expect(getPaymentEligibility({ ...ok, countryCode: "AR", lines: [line()] })).toEqual({ eligible: false, reason: "market_not_supported" });
    expect(getPaymentEligibility({ ...ok, gateways: [], lines: [line()] })).toEqual({ eligible: false, reason: "disabled" });
  });
});
