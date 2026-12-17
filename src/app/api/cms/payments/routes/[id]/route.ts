import { deleteSkuRoute } from "@/lib/cms/payments/routes.server";
import { json, paymentsRoute } from "@/lib/cms/payments/route.server";
import { auditChange } from "@/lib/cms/server/audit-logs.server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const DELETE = paymentsRoute("edit", async ({ params, user }) => {
  const rule = await deleteSkuRoute(params.id);
  await auditChange({
    user, module: "payments", entityType: "payment_sku_route", entityId: params.id, label: rule.matchValue,
    action: "delete", details: `Removed ${rule.matchType} rule ${rule.matchValue}`,
  });
  return json({ ok: true });
});
