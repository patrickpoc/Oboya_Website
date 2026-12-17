import { isUuid } from "@/lib/cms/customers/validation";
import { EXPORT_MAX_ORDERS, EXPORT_MIME, exportFilename, parseExportFormat, toCsv, toJson, toXlsx } from "@/lib/cms/orders/export";
import { auditExport, loadExportOrders } from "@/lib/cms/orders/payments.server";
import { parseOrderListQuery } from "@/lib/cms/orders/validation";
import { listFilteredOrderIds } from "@/lib/cms/server/orders.server";
import { exportGuard, json, paymentsRoute, wantsSensitive } from "@/lib/cms/payments/route.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Bulk export: `ids=a,b,c` (selection) or the list filters (same query string as /api/cms/orders). */
export const GET = paymentsRoute("edit", async ({ request, user }) => {
  const blocked = await exportGuard(request, user);
  if (blocked) return blocked;
  const sensitive = wantsSensitive(request);
  const params = new URL(request.url).searchParams;
  const format = parseExportFormat(params.get("format"));
  if (!format) return json({ error: "Invalid format" }, { status: 400 });
  let ids: string[];
  let truncated = false;
  const rawIds = params.get("ids");
  if (rawIds) {
    ids = [...new Set(rawIds.split(",").map((s) => s.trim()))];
    if (ids.length > EXPORT_MAX_ORDERS || ids.some((id) => !isUuid(id))) return json({ error: "Invalid ids" }, { status: 400 });
  } else {
    ({ ids, truncated } = await listFilteredOrderIds(parseOrderListQuery(params), user, EXPORT_MAX_ORDERS));
  }
  const orders = await loadExportOrders(ids, sensitive);
  await auditExport(user, orders.length, format, undefined, sensitive);
  const body = format === "csv" ? toCsv(orders) : format === "json" ? toJson(orders) : Buffer.from(toXlsx(orders));
  return new Response(body, {
    headers: {
      "Content-Type": EXPORT_MIME[format],
      "Content-Disposition": `attachment; filename="${exportFilename(format)}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...(truncated ? { "X-Export-Truncated": "1" } : {}),
    },
  });
});
