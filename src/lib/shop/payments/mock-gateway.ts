/**
 * PAYMENTS_MOCK_GATEWAY=true fakes Mercado Pago (preference + payment fetch) for local dev and e2e.
 * Fails closed: never active on Vercel production, and never in a production build unless CI is set.
 */
export function isMockGateway(env: Record<string, string | undefined> = process.env): boolean {
  if (env.PAYMENTS_MOCK_GATEWAY?.trim() !== "true") return false;
  if (env.VERCEL_ENV === "production") return false;
  if (env.NODE_ENV === "production" && !env.CI) return false;
  return true;
}
