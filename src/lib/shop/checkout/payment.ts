/**
 * `CHECKOUT_PAYMENTS_ENABLED` is the legacy static flag (the RFQ page never renders a payment UI from it).
 * Real availability comes from the server: PAYMENTS_ENABLED + enabled gateway accounts, evaluated with
 * `getPaymentEligibility` (pure, shared by the checkout UI and the payment API).
 */
export const CHECKOUT_PAYMENTS_ENABLED = false;

export { getPaymentEligibility } from "@/lib/shop/payments/eligibility";
export type { IneligibleReason, PaymentEligibility, PublicGateway } from "@/lib/shop/payments/types";
