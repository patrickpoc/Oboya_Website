import "server-only";

import { createServiceClient } from "@/lib/supabase/admin";
import { getAccountCredentials, mapAccountRow } from "./accounts.server";
import { applyPaymentEvent } from "./apply-event.server";
import { findMpPaymentByReference, getMpPayment, type MpPayment } from "./mercadopago.server";
import { checkPaymentMatchesAttempt, toApplyEventPayload } from "./mercadopago-map";
import type { AttemptStatus } from "./types";

const OPEN = ["created", "redirected", "pending", "rejected"];
const EXPIRY_GRACE_MS = 2 * 60 * 1000;
/** Gateway unreachable: an attempt with no provider payment id is expired locally this long after expires_at. */
export const LOCAL_EXPIRE_NO_PAYMENT_MS = 30 * 60 * 1000;
/** ...and one that has a provider payment id only after this long (the gateway had ample time to answer). */
export const LOCAL_EXPIRE_WITH_PAYMENT_MS = 24 * 60 * 60 * 1000;

/** Conservative local-expiry rule when the gateway refetch throws. */
export function canExpireLocally(a: { provider_payment_id: string | null; expires_at: string | null }, now = Date.now()): boolean {
  if (!a.expires_at) return false;
  const overdue = now - new Date(a.expires_at).getTime();
  if (!Number.isFinite(overdue)) return false;
  return overdue > (a.provider_payment_id ? LOCAL_EXPIRE_WITH_PAYMENT_MS : LOCAL_EXPIRE_NO_PAYMENT_MS);
}

type AttemptRow = {
  id: string; order_id: string; account_id: string; gateway: string; status: string;
  amount: number | string; currency: string; provider_payment_id: string | null; expires_at: string | null;
};

/** Marks failures of the gateway call itself, as opposed to apply/DB errors. */
export class GatewayFetchError extends Error {}

/** Pending attempts the gateway still reports as open get this much extra time instead of expiring. */
export const PENDING_EXTENSION_MS = 24 * 60 * 60 * 1000;
const REFUND_PENDING_MS = 15 * 60 * 1000;
/** A refund row the gateway never shows after this long was never created (the POST timed out), so it frees the balance. */
const REFUND_ABSENT_MS = 24 * 60 * 60 * 1000;

type Refetch = { applied: boolean; status: AttemptStatus | null; payment: MpPayment | null };

/** Re-fetches the MP payment (by id, else by external_reference) and applies it. `applied` is true when the state advanced. */
async function refetchAndApply(attempt: AttemptRow, accountRow: Record<string, unknown>): Promise<Refetch> {
  const none: Refetch = { applied: false, status: null, payment: null };
  if (attempt.gateway !== "mercadopago") return none;
  const account = mapAccountRow(accountRow);
  const creds = getAccountCredentials(account.secretRef);
  if (!creds) return none;
  let payment;
  try {
    payment = attempt.provider_payment_id
      ? await getMpPayment(creds.accessToken, attempt.provider_payment_id)
      : await findMpPaymentByReference(creds.accessToken, attempt.order_id, attempt.id);
  } catch (error) {
    throw new GatewayFetchError(error instanceof Error ? error.message : "gateway fetch failed");
  }
  if (!payment || checkPaymentMatchesAttempt(payment, attempt)) return none;
  const payload = toApplyEventPayload(attempt.id, payment);
  if (!payload) return { ...none, payment };
  return { applied: (await applyPaymentEvent(payload)).applied, status: payload.status, payment };
}

type MpRefund = { id?: number | string; amount?: number; status?: string };
const cents = (n: unknown) => Math.round(Number(n) * 100);

/** Matches pending refund rows against the payment's refunds (by provider id, else by exact amount) and settles them. */
export function planRefundSettlements(
  rows: Array<{ id: string; amount: number | string; provider_refund_id: string | null; created_at: string }>,
  mpRefunds: MpRefund[],
  ctx: { claimedIds?: string[]; approvedCents?: number; refundedCents?: number; now?: number } = {}
): Array<{ id: string; status: "approved" | "failed" | "pending"; provider_refund_id: string | null }> {
  const now = ctx.now ?? Date.now();
  // Ids already owned by ANY refund row of the attempt (approved/failed too) can never settle another row.
  const claimed = new Set<string>([...(ctx.claimedIds ?? []), ...rows.map((r) => r.provider_refund_id).filter((v): v is string => Boolean(v))]);
  // Gateway refunded more than our approved rows explain: an unmatched row may still be real, keep it pending.
  const unexplained = (ctx.refundedCents ?? 0) > (ctx.approvedCents ?? 0);
  const out: Array<{ id: string; status: "approved" | "failed" | "pending"; provider_refund_id: string | null }> = [];
  for (const row of rows) {
    const match =
      mpRefunds.find((r) => row.provider_refund_id && String(r.id) === row.provider_refund_id) ??
      (row.provider_refund_id ? undefined : mpRefunds.find((r) => !claimed.has(String(r.id)) && cents(r.amount) === cents(row.amount)));
    if (match) {
      claimed.add(String(match.id));
      const mp = String(match.status ?? "approved");
      out.push({ id: row.id, status: mp === "approved" ? "approved" : mp === "rejected" || mp === "cancelled" ? "failed" : "pending", provider_refund_id: String(match.id) });
    } else if (!unexplained && now - new Date(row.created_at).getTime() > REFUND_ABSENT_MS) {
      out.push({ id: row.id, status: "failed", provider_refund_id: row.provider_refund_id });
    }
  }
  return out;
}

export type ReconcileTotals = { expired: number; recovered: number; checked: number; errors: number };

/**
 * 1) Open attempts past expires_at: recover the real state if the gateway has one, else expire them
 *    (payment_apply_event releases reserved stock). 2) Open attempts older than `staleMinutes`: re-fetch to
 *    recover missed webhooks.
 */
export async function reconcilePayments({ staleMinutes = 30, limit = 25 } = {}): Promise<ReconcileTotals> {
  const db = createServiceClient();
  const totals: ReconcileTotals = { expired: 0, recovered: 0, checked: 0, errors: 0 };
  const cols = "id, order_id, account_id, gateway, status, amount, currency, provider_payment_id, expires_at";
  const accounts = new Map<string, Record<string, unknown>>();
  const account = async (id: string) => {
    if (!accounts.has(id)) {
      const { data } = await db.from("payment_gateway_accounts").select("*").eq("id", id).maybeSingle();
      accounts.set(id, (data as Record<string, unknown>) ?? {});
    }
    return accounts.get(id)!;
  };

  const { data: due } = await db.from("payment_attempts").select(cols).in("status", OPEN)
    .lt("expires_at", new Date(Date.now() - EXPIRY_GRACE_MS).toISOString()).order("expires_at").limit(limit);
  for (const a of (due ?? []) as AttemptRow[]) {
    try {
      totals.checked++;
      const acc = await account(a.account_id);
      let recovered = false;
      try {
        if (Object.keys(acc).length > 0) {
          const result = await refetchAndApply(a, acc);
          recovered = result.applied;
          // MP still reports the payment as open (pending / in_process): give it more time instead of expiring it.
          if (result.status === "pending") {
            await db.from("payment_attempts").update({ expires_at: new Date(Date.now() + PENDING_EXTENSION_MS).toISOString() })
              .eq("id", a.id).in("status", OPEN);
            if (recovered) totals.recovered++;
            continue;
          }
        }
      } catch (error) {
        if (!(error instanceof GatewayFetchError)) throw error; // apply/DB failure: never expire locally
        // Gateway unreachable: expire locally only when the conservative rule allows, so the queue advances and stock is released.
        if (canExpireLocally(a) && (await applyPaymentEvent({ attempt_id: a.id, status: "expired" })).applied) totals.expired++;
        else totals.errors++;
        continue;
      }
      if (recovered) { totals.recovered++; continue; }
      const { data: fresh } = await db.from("payment_attempts").select("status").eq("id", a.id).maybeSingle();
      if (fresh && OPEN.includes(String((fresh as { status: string }).status))) {
        if ((await applyPaymentEvent({ attempt_id: a.id, status: "expired" })).applied) totals.expired++;
      }
    } catch {
      totals.errors++;
    }
  }

  const cutoff = new Date(Date.now() - staleMinutes * 60_000).toISOString();
  const { data: stale } = await db.from("payment_attempts").select(cols).in("status", OPEN)
    .lt("updated_at", cutoff).or(`expires_at.is.null,expires_at.gte.${new Date().toISOString()}`).order("updated_at").limit(limit);
  for (const a of (stale ?? []) as AttemptRow[]) {
    try {
      totals.checked++;
      const acc = await account(a.account_id);
      if (Object.keys(acc).length && (await refetchAndApply(a, acc)).applied) totals.recovered++;
    } catch {
      totals.errors++;
    }
  }

  // Pending refunds the admin POST never settled (timeout / 5xx): ask the gateway what happened.
  const refundCutoff = new Date(Date.now() - REFUND_PENDING_MS).toISOString();
  const { data: pendingRefunds } = await db.from("payment_refunds").select("id, attempt_id, amount, provider_refund_id, created_at")
    .eq("status", "pending").lt("created_at", refundCutoff).order("created_at").limit(limit);
  const byAttempt = new Map<string, NonNullable<typeof pendingRefunds>>();
  for (const r of pendingRefunds ?? []) byAttempt.set(String(r.attempt_id), [...(byAttempt.get(String(r.attempt_id)) ?? []), r]);
  for (const [attemptId, rows] of byAttempt) {
    try {
      totals.checked++;
      const { data } = await db.from("payment_attempts").select(cols).eq("id", attemptId).maybeSingle();
      const a = data as AttemptRow | null;
      if (!a?.provider_payment_id) continue;
      const acc = await account(a.account_id);
      if (!Object.keys(acc).length) continue;
      const { payment } = await refetchAndApply(a, acc);
      if (!payment) continue;
      const { data: all } = await db.from("payment_refunds").select("provider_refund_id, amount, status").eq("attempt_id", attemptId);
      const others = (all ?? []) as Array<{ provider_refund_id: string | null; amount: number | string; status: string }>;
      const plan = planRefundSettlements(rows as never, payment.refunds ?? [], {
        claimedIds: others.map((r) => r.provider_refund_id).filter((v): v is string => Boolean(v)),
        approvedCents: others.filter((r) => r.status === "approved").reduce((sum, r) => sum + cents(r.amount), 0),
        refundedCents: cents(payment.transaction_amount_refunded ?? 0),
      });
      for (const item of plan) {
        if (item.status === "pending") continue;
        const { error } = await db.from("payment_refunds").update({ status: item.status, provider_refund_id: item.provider_refund_id })
          .eq("id", item.id).eq("status", "pending");
        if (error) totals.errors++;
        else totals.recovered++;
      }
    } catch {
      totals.errors++;
    }
  }
  return totals;
}
