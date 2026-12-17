import "server-only";
import { after } from "next/server";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";
import { isProductionLike } from "@/lib/security/runtime";
import { classifyCrmResponse, MIN_SECRET_LENGTH, signLeadBody, validateCrmUrl } from "./contract.mjs";

const TIMEOUT_MS = 8000;
const MAX_ATTEMPTS = 8;
const PENDING_MIN_AGE_MS = 5 * 60 * 1000;

export type OrderStatusPayload = {
  event: "order.status_changed";
  eventId: string;
  orderId: string;
  reference: string;
  status: string;
  quoteVersion: number;
  submissionId: string | null;
  crmAccountId: string | null;
  occurredAt: string;
};

/** Fixed key order so retries of the same event are byte-identical. No contact data leaves the site. */
export function buildOrderStatusBody(p: OrderStatusPayload): string {
  return JSON.stringify({
    event: p.event, eventId: p.eventId, orderId: p.orderId, reference: p.reference, status: p.status,
    quoteVersion: p.quoteVersion, submissionId: p.submissionId, crmAccountId: p.crmAccountId, occurredAt: p.occurredAt,
  });
}

export const orderStatusIdempotencyKey = (orderId: string, eventId: string) => `${orderId}:${eventId}`;

const orderUrl = () => validateCrmUrl(process.env.CRM_ORDER_STATUS_URL, process.env.NODE_ENV === "production");
export function orderSecret(): string | null {
  // Production/hosted: a dedicated secret is mandatory (no fallback to the inbound-leads secret).
  const dedicated = (process.env.CRM_ORDERS_SECRET || "").trim();
  const s = dedicated || (isProductionLike() ? "" : (process.env.INBOUND_LEADS_SECRET || "").trim());
  return s.length >= MIN_SECRET_LENGTH ? s : null;
}
export const isOrderStatusSyncConfigured = () => Boolean(orderUrl() && orderSecret() && isServiceRoleConfigured());

type OrderRow = {
  id: string; reference: string; status: string; current_quote_version: number; submission_id: string | null;
  company_id: string; updated_at: string; crm_status_sync_attempts: number;
};

export type OrderSyncOutcome = "sent" | "retry" | "failed" | "skipped";

async function write(order: OrderRow, patch: Record<string, unknown>) {
  try {
    // Never overwrite the state of a newer transition (it resets the row to pending with another status/version).
    const { error } = await createServiceClient().from("customer_orders").update(patch)
      .eq("id", order.id).eq("status", order.status).eq("current_quote_version", order.current_quote_version);
    if (error) console.warn("CRM order sync status update failed:", error.code ?? "unknown");
  } catch {
    console.warn("CRM order sync status update failed");
  }
}

/** Sends the current status of one order and records the result. Never logs secrets, body or response. */
export async function forwardOrderStatus(orderId: string): Promise<OrderSyncOutcome> {
  if (!isServiceRoleConfigured()) return "skipped";
  const db = createServiceClient();
  const { data } = await db.from("customer_orders")
    .select("id, reference, status, current_quote_version, submission_id, company_id, updated_at, crm_status_sync_attempts")
    .eq("id", orderId).maybeSingle();
  const order = data as OrderRow | null;
  if (!order) return "skipped";

  const url = orderUrl();
  const secret = orderSecret();
  if (!url || !secret) {
    await write(order, { crm_status_sync_status: "skipped", crm_status_sync_last_error: "not_configured" });
    return "skipped";
  }

  const [{ data: event }, { data: company }] = await Promise.all([
    db.from("customer_order_events").select("id, created_at").eq("order_id", order.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("customer_companies").select("crm_account_id").eq("id", order.company_id).maybeSingle(),
  ]);
  const eventId = (event as { id: string } | null)?.id ?? order.id;
  const body = buildOrderStatusBody({
    event: "order.status_changed", eventId, orderId: order.id, reference: order.reference, status: order.status,
    quoteVersion: order.current_quote_version, submissionId: order.submission_id,
    crmAccountId: (company as { crm_account_id: string | null } | null)?.crm_account_id ?? null,
    occurredAt: (event as { created_at: string } | null)?.created_at ?? order.updated_at,
  });

  let result: number | "network" | "timeout";
  try {
    const res = await fetch(url, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "Content-Type": "application/json",
        "X-Oboya-Signature": signLeadBody(secret, body, Math.floor(Date.now() / 1000)),
        "Idempotency-Key": orderStatusIdempotencyKey(order.id, eventId),
      },
      body,
    });
    result = res.status;
  } catch (error) {
    result = error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network";
  }

  const verdict = classifyCrmResponse(result);
  const label = typeof result === "number" ? `http_${result}` : result;
  const attempts = order.crm_status_sync_attempts + 1;
  if (verdict === "sent") {
    await write(order, { crm_status_sync_status: "sent", crm_status_sync_attempts: attempts, crm_status_synced_at: new Date().toISOString(), crm_status_sync_last_error: null });
    return "sent";
  }
  if (verdict === "retry" && attempts < MAX_ATTEMPTS) {
    await write(order, { crm_status_sync_status: "pending", crm_status_sync_attempts: attempts, crm_status_sync_last_error: label });
    return "retry";
  }
  await write(order, { crm_status_sync_status: "failed", crm_status_sync_attempts: attempts, crm_status_sync_last_error: (verdict === "retry" ? `max_attempts:${label}` : label).slice(0, 200) });
  return "failed";
}

/** Fire-and-forget after the response. Never throws. */
export function scheduleOrderStatusSync(orderId: string): void {
  try {
    after(async () => {
      try {
        await forwardOrderStatus(orderId);
      } catch {
        console.warn("CRM order sync failed");
      }
    });
  } catch {
    console.warn("CRM order sync could not be scheduled");
  }
}

/** Cron retry for rows left `pending` (failed attempt, expiry cron, customer-side transitions). */
export async function syncPendingOrderStatusBatch(limit = 25) {
  const totals = { processed: 0, sent: 0, retried: 0, failed: 0 };
  const cutoff = new Date(Date.now() - PENDING_MIN_AGE_MS).toISOString();
  const { data, error } = await createServiceClient().from("customer_orders").select("id")
    .eq("crm_status_sync_status", "pending").lt("updated_at", cutoff).order("updated_at", { ascending: true }).limit(limit);
  if (error) throw new Error(`crm order batch query failed: ${error.code ?? "unknown"}`);
  for (const row of (data ?? []) as { id: string }[]) {
    const outcome = await forwardOrderStatus(row.id).catch(() => "failed" as OrderSyncOutcome);
    totals.processed++;
    if (outcome === "sent") totals.sent++;
    else if (outcome === "retry") totals.retried++;
    else if (outcome === "failed") totals.failed++;
  }
  return totals;
}
