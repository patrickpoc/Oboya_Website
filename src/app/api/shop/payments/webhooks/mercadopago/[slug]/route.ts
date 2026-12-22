import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/admin";
import { getAccountCredentials, getPaymentAccountBySlug } from "@/lib/shop/payments/accounts.server";
import { applyPaymentEvent } from "@/lib/shop/payments/apply-event.server";
import { getMpChargebackPaymentIds, getMpPayment } from "@/lib/shop/payments/mercadopago.server";
import { checkPaymentMatchesAttempt, toApplyEventPayload } from "@/lib/shop/payments/mercadopago-map";
import { verifyMercadoPagoSignature } from "@/lib/shop/payments/mercadopago-signature";
import { finishWebhookEvent, recordWebhookEvent } from "@/lib/shop/payments/webhook-dedupe.server";

export const runtime = "nodejs";

const BODY_MAX_BYTES = 64 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9-]{3,40}$/;

type Account = NonNullable<Awaited<ReturnType<typeof getPaymentAccountBySlug>>>;

/** Returns an error code to store on the event, or null when applied/ignored cleanly. */
async function processPayment(account: Account, accessToken: string, paymentId: string): Promise<string | null> {
  const payment = await getMpPayment(accessToken, paymentId);
  const attemptId = String(payment.metadata?.attempt_id ?? "");
  const db = createServiceClient();
  const { data: attempt } = UUID.test(attemptId)
    ? await db.from("payment_attempts").select("id, order_id, account_id, amount, currency, status, provider_payment_id").eq("id", attemptId).maybeSingle()
    : { data: null };
  if (!attempt || attempt.account_id !== account.id) return "attempt_not_found";
  const mismatch = checkPaymentMatchesAttempt(payment, attempt);
  if (mismatch) return mismatch;
  // A second payment on a settled attempt is never allowed to overwrite the first one.
  const settled = ["approved", "partially_refunded", "refunded", "charged_back", "in_mediation"].includes(attempt.status);
  if (settled && attempt.provider_payment_id && attempt.provider_payment_id !== String(payment.id)) return "other_payment";
  const payload = toApplyEventPayload(attempt.id, payment);
  if (!payload) return "unknown_status";
  const result = await applyPaymentEvent(payload);
  return result.applied ? null : (result.reason ?? "ignored");
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUG.test(slug)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  let account: Account | null;
  try {
    account = await getPaymentAccountBySlug(slug);
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
  if (!account || account.gateway !== "mercadopago") return NextResponse.json({ error: "not_found" }, { status: 404 });
  const credentials = getAccountCredentials(account.secretRef);
  if (!credentials) return NextResponse.json({ error: "unavailable" }, { status: 503 });

  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > BODY_MAX_BYTES) return NextResponse.json({ error: "too_large" }, { status: 413 });
  const raw = (await request.text()).slice(0, BODY_MAX_BYTES);
  let body: { type?: string; action?: string; data?: { id?: string | number } } = {};
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    body = {};
  }
  const url = new URL(request.url);
  const dataId = url.searchParams.get("data.id") ?? (body.data?.id != null ? String(body.data.id) : null);
  const requestId = request.headers.get("x-request-id");
  const signature = request.headers.get("x-signature");

  const verdict = verifyMercadoPagoSignature({
    signatureHeader: signature,
    requestId,
    dataId,
    secret: credentials.webhookSecret,
    nowSeconds: Math.floor(Date.now() / 1000),
  });
  if (!verdict.ok) {
    // Unsigned/forged calls are never stored (they would let anyone fill the table): log without headers, body or
    // secrets, and stamp the account so the admin can see that rejected calls are arriving.
    console.warn("mp webhook rejected:", { account: account.slug, reason: verdict.reason });
    try {
      await createServiceClient()
        .from("payment_gateway_accounts")
        .update({ last_invalid_webhook_at: new Date().toISOString() })
        .eq("id", account.id)
        // Throttle: a flood of forged calls must not become a write per request.
        .or(`last_invalid_webhook_at.is.null,last_invalid_webhook_at.lt.${new Date(Date.now() - 60_000).toISOString()}`);
    } catch {
      // best effort
    }
    return NextResponse.json({ error: "invalid_signature" }, { status: 400 });
  }

  const type = body.type ?? url.searchParams.get("type") ?? "";
  const externalId = requestId || `${dataId ?? "none"}:${body.action ?? type}`;
  try {
    const event = await recordWebhookEvent({
      gateway: "mercadopago",
      accountId: account.id,
      externalId,
      eventType: type || null,
      payload: { type, action: body.action ?? null, data: { id: dataId } },
      signatureOk: true,
    });
    if (event.duplicate) return NextResponse.json({ ok: true, duplicate: true });
    const db = createServiceClient();
    await db.from("payment_gateway_accounts").update({ last_webhook_at: new Date().toISOString() }).eq("id", account.id);

    // PAYMENTS_ENABLED (kill switch) deliberately does NOT gate this handler: it only blocks creating new checkouts.
    // Payments already started must keep settling (approve, refund, chargeback), so signed events are always applied.
    let error: string | null = null;
    try {
      if (!dataId) {
        error = "missing_data_id";
      } else if (type === "payment") {
        error = await processPayment(account, credentials.accessToken, dataId);
      } else if (type === "topic_chargebacks_wh") {
        for (const paymentId of await getMpChargebackPaymentIds(credentials.accessToken, dataId)) {
          error = (await processPayment(account, credentials.accessToken, paymentId)) ?? error;
        }
      } else {
        error = "ignored_type";
      }
    } catch (processingError) {
      // MP says the payment does not exist (stale/test notification): retries would never succeed, so close the event.
      if ((processingError as { status?: unknown } | null)?.status === 404) {
        await finishWebhookEvent(event.id, "payment_not_found");
        return NextResponse.json({ error: "payment_not_found" });
      }
      // Leave the event unprocessed so Mercado Pago's retry (or the reconcile cron) tries again.
      console.error("mp webhook processing failed:", processingError instanceof Error ? processingError.message : "unknown");
      await db.from("payment_webhook_events").update({ error: "processing_failed" }).eq("id", event.id);
      return NextResponse.json({ error: "processing_failed" }, { status: 500 });
    }
    await finishWebhookEvent(event.id, error);
    return NextResponse.json({ ok: true });
  } catch (recordError) {
    console.error("mp webhook failed:", recordError instanceof Error ? recordError.message : "unknown");
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
}
