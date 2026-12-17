import type { PayableLine, PaymentEligibility, PublicGateway } from "./types";

/**
 * Pure and shared by the checkout UI and the server. `gateways` is the public list of enabled, configured
 * accounts ({country, currency}); an empty list means payments are off.
 */
export function getPaymentEligibility(input: {
  lines: PayableLine[];
  countryCode: string;
  currency: string;
  gateways: PublicGateway[];
}): PaymentEligibility {
  if (input.gateways.length === 0) return { eligible: false, reason: "disabled" };
  const market = input.gateways.filter((gateway) => gateway.country === input.countryCode);
  if (market.length === 0) return { eligible: false, reason: "market_not_supported" };
  if (!market.some((gateway) => gateway.currency === input.currency)) return { eligible: false, reason: "currency_mismatch" };
  if (input.lines.some((line) => line.saleMode === "quote")) return { eligible: false, reason: "quote_in_cart" };
  if (input.lines.some((line) => line.sample)) return { eligible: false, reason: "sample_in_cart" };
  if (input.lines.length === 0 || input.lines.some((line) => !(typeof line.unitPrice === "number" && line.unitPrice > 0))) {
    return { eligible: false, reason: "unpriced_line" };
  }
  return { eligible: true };
}
