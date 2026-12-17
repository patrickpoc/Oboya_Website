import { listSkuRouteRows, saveSkuRoutes } from "@/lib/cms/payments/routes.server";
import { json, paymentsRoute } from "@/lib/cms/payments/route.server";
import { parseRouteInput } from "@/lib/cms/payments/validation";
import { auditChange } from "@/lib/cms/server/audit-logs.server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = paymentsRoute("view", async () => json({ ok: true, routes: await listSkuRouteRows() }));

/** Create/re-point rules for one SKU or a bulk paste; SKUs are validated against the live catalogue. */
export const POST = paymentsRoute("edit", async ({ request, user }) => {
  const parsed = parseRouteInput(await request.json().catch(() => null));
  if (!parsed.ok) return json({ error: parsed.error }, { status: 400 });
  const result = await saveSkuRoutes(parsed.value);
  if (result.saved > 0) {
    await auditChange({
      user, module: "payments", entityType: "payment_sku_route", entityId: parsed.value.accountId,
      action: parsed.value.values.length > 1 ? "import" : "create",
      details: `${result.saved} SKU route(s) saved for account ${parsed.value.accountId}`,
    });
  }
  return json({ ok: true, ...result }, { status: result.saved > 0 ? 200 : 422 });
});
