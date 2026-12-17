import { listGatewayAccounts } from "@/lib/cms/payments/gateways.server";
import { json, paymentsRoute } from "@/lib/cms/payments/route.server";
import { paymentsBaseUrl } from "@/lib/shop/payments/base-url";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Accounts with computed status. Credentials are reported as presence booleans only. */
export const GET = paymentsRoute("view", async ({ request }) => {
  const base = paymentsBaseUrl(request);
  const accounts = await listGatewayAccounts();
  return json({ ok: true, baseUrl: base, accounts: accounts.map((a) => ({ ...a, webhookUrl: base ? `${base}${a.webhookPath}` : null })) });
});
