import { redactPayment } from "@/lib/cms/orders/redact";
import { PDF_MAX_BYTES, parsePublishPayload, validatePdf } from "@/lib/cms/orders/validation";
import { getAdminOrder, publishQuoteVersion } from "@/lib/cms/server/orders.server";
import { badRequest, customerRoute, json } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Publishes quote version N+1. multipart/form-data: `payload` (JSON: lines, currency, customerNote,
 * validUntil | validityDays) and optional `file` (PDF, magic-byte checked, <= 4 MB).
 */
export const POST = customerRoute("edit", async ({ params, request, user }) => {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > PDF_MAX_BYTES + 256 * 1024) return badRequest("Request too large");
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return badRequest("Expected multipart/form-data");
  }
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("payload") ?? ""));
  } catch {
    return badRequest("Invalid payload");
  }
  const order = await getAdminOrder(params.id);
  const parsed = parsePublishPayload(raw, order);
  if (!parsed.ok) return badRequest(parsed.error);

  let pdf: { bytes: Uint8Array } | null = null;
  const file = form.get("file");
  if (file instanceof File && file.size > 0) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const problem = validatePdf({ type: file.type, size: bytes.byteLength }, bytes.subarray(0, 8));
    if (problem) return badRequest(problem);
    pdf = { bytes };
  }
  return json({ ok: true, order: redactPayment(await publishQuoteVersion(params.id, parsed.value, pdf, user), user) }, { status: 201 });
});
