import "server-only";
import { classifyCrmResponse } from "@/lib/crm/contract.mjs";
import { buildOrderEventBody, includePii, loadOrderSnapshot, orderEventsUrl, signOrderEvent, type OrderEventName } from "@/lib/crm/order-events.server";
import { orderSecret } from "@/lib/crm/order-status.server";
import { createServiceClient } from "@/lib/supabase/admin";

const TIMEOUT_MS = 8000;
export const OUTBOX_MAX_ATTEMPTS = 8;
const BACKOFF_MINUTES = [1, 5, 15, 60, 120, 240, 480];
const NOT_CONFIGURED_WAIT_MS = 6 * 60 * 60 * 1000;
const CLAIM_LEASE_MS = 5 * 60 * 1000;

export type DeliveryVerdict = "sent" | "retry" | "failed";

/** 2xx sent; 408/429/5xx/network/timeout retry; any other 4xx (and 3xx) is final. */
export function classifyDelivery(result: number | "network" | "timeout"): DeliveryVerdict {
  if (result === 408 || result === 429) return "retry";
  return classifyCrmResponse(result);
}

/** Minutes to wait after the Nth failed attempt (1-based); null = give up (dead). */
export function nextBackoffMinutes(attempts: number): number | null {
  if (attempts >= OUTBOX_MAX_ATTEMPTS) return null;
  return BACKOFF_MINUTES[Math.min(attempts, BACKOFF_MINUTES.length) - 1] ?? BACKOFF_MINUTES.at(-1)!;
}

type OutboxRow = {
  id: string; event: OrderEventName; aggregate_id: string; idempotency_key: string;
  payload: { attempt_id?: string } | null; attempts: number; next_attempt_at: string; created_at: string;
};

async function settle(id: string, patch: Record<string, unknown>) {
  const { error } = await createServiceClient().from("integration_outbox").update(patch).eq("id", id);
  if (error) console.warn("integration outbox update failed:", error.code ?? "unknown");
}

export type OutboxOutcome = "sent" | "retry" | "dead" | "skipped" | "lost";

async function deliver(row: OutboxRow): Promise<OutboxOutcome> {
  const url = orderEventsUrl();
  const secret = orderSecret();
  if (!url || !secret) {
    // Not configured yet: keep the row pending (no attempt counted) so the backlog is sent once env is set.
    await settle(row.id, { next_attempt_at: new Date(Date.now() + NOT_CONFIGURED_WAIT_MS).toISOString(), last_error: "not_configured" });
    return "skipped";
  }
  const snapshot = await loadOrderSnapshot(row.aggregate_id, row.payload?.attempt_id);
  if (!snapshot) {
    await settle(row.id, { status: "dead", last_error: "order_not_found" });
    return "dead";
  }
  const body = buildOrderEventBody(snapshot, { event: row.event, eventId: row.id, occurredAt: row.created_at }, includePii());
  let result: number | "network" | "timeout";
  try {
    const res = await fetch(url, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS), headers: signOrderEvent(secret, body, row.idempotency_key), body });
    result = res.status;
  } catch (error) {
    result = error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network";
  }
  const label = typeof result === "number" ? `http_${result}` : result;
  const attempts = row.attempts + 1;
  const verdict = classifyDelivery(result);
  if (verdict === "sent") {
    await settle(row.id, { status: "sent", attempts, sent_at: new Date().toISOString(), last_error: null });
    return "sent";
  }
  const wait = verdict === "retry" ? nextBackoffMinutes(attempts) : null;
  if (wait === null) {
    await settle(row.id, { status: "dead", attempts, last_error: (verdict === "retry" ? `max_attempts:${label}` : label).slice(0, 200) });
    return "dead";
  }
  await settle(row.id, { status: "failed", attempts, last_error: label, next_attempt_at: new Date(Date.now() + wait * 60_000).toISOString() });
  return "retry";
}

/** Processes due CRM rows. A lease (next_attempt_at pushed ahead) stops concurrent crons from double-sending. */
export async function processOutboxBatch(limit = 25) {
  const db = createServiceClient();
  const totals = { processed: 0, sent: 0, retried: 0, dead: 0, skipped: 0 };
  const { data, error } = await db.from("integration_outbox")
    .select("id, event, aggregate_id, idempotency_key, payload, attempts, next_attempt_at, created_at")
    .eq("target", "crm").in("status", ["pending", "failed"]).lte("next_attempt_at", new Date().toISOString())
    .order("next_attempt_at", { ascending: true }).limit(limit);
  if (error) throw new Error(`integration outbox query failed: ${error.code ?? "unknown"}`);
  for (const row of (data ?? []) as OutboxRow[]) {
    const { data: claimed } = await db.from("integration_outbox")
      .update({ next_attempt_at: new Date(Date.now() + CLAIM_LEASE_MS).toISOString() })
      .eq("id", row.id).eq("next_attempt_at", row.next_attempt_at).in("status", ["pending", "failed"]).select("id");
    if (!claimed?.length) continue;
    const outcome = await deliver(row).catch(() => "retry" as OutboxOutcome);
    totals.processed++;
    if (outcome === "sent") totals.sent++;
    else if (outcome === "retry") totals.retried++;
    else if (outcome === "dead") totals.dead++;
    else if (outcome === "skipped") totals.skipped++;
  }
  return totals;
}
