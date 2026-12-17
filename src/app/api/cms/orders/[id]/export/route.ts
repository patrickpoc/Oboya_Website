import { EXPORT_MIME, exportFilename, parseExportFormat, toCsv, toJson, toXlsx } from "@/lib/cms/orders/export";
import { auditExport, loadExportOrders } from "@/lib/cms/orders/payments.server";
import { exportGuard, json, paymentsRoute, wantsSensitive } from "@/lib/cms/payments/route.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** One order as CSV / XLSX / JSON (`payments` edit; audited). */
export const GET = paymentsRoute("edit", async ({ params, request, user }) => {
  const blocked = await exportGuard(request, user);
  if (blocked) return blocked;
  const sensitive = wantsSensitive(request);
  const format = parseExportFormat(new URL(request.url).searchParams.get("format"));
  if (!format) return json({ error: "Invalid format" }, { status: 400 });
  const orders = await loadExportOrders([params.id], sensitive);
  if (orders.length === 0) return json({ error: "Not found" }, { status: 404 });
  await auditExport(user, 1, format, params.id, sensitive);
  const body = format === "csv" ? toCsv(orders) : format === "json" ? toJson(orders) : Buffer.from(toXlsx(orders));
  return new Response(body, {
    headers: {
      "Content-Type": EXPORT_MIME[format],
      "Content-Disposition": `attachment; filename="${exportFilename(format, orders[0].reference)}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
