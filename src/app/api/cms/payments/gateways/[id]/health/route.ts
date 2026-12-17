import { runGatewayHealth } from "@/lib/cms/payments/gateways.server";
import { json, paymentsRoute } from "@/lib/cms/payments/route.server";
import { auditChange } from "@/lib/cms/server/audit-logs.server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Mercado Pago: GET /users/me + /v1/payment_methods with the env token; caches methods, stores the outcome. */
export const POST = paymentsRoute("edit", async ({ params, user }) => {
  const account = await runGatewayHealth(params.id);
  await auditChange({
    user, module: "payments", entityType: "payment_gateway_account", entityId: account.id, label: account.slug,
    action: "health_check", details: account.lastHealthOk ? "Health check ok" : `Health check failed: ${account.lastHealthError ?? ""}`,
  });
  return json({ ok: true, healthy: account.lastHealthOk === true, error: account.lastHealthError, lastHealthAt: account.lastHealthAt, supportedMethods: account.supportedMethods });
});
