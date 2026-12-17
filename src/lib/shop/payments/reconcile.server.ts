import "server-only";

import { createServiceClient } from "@/lib/supabase/admin";
import { getAccountCredentials, mapAccountRow } from "./accounts.server";
import { applyPaymentEvent } from "./apply-event.server";
import { findMpPaymentByReference, getMpPayment } from "./mercadopago.server";
import { checkPaymentMatchesAttempt, toApplyEventPayload } from "./mercadopago-map";

const OPEN = ["created", "redirected", "pending", "rejected"];
const EXPIRY_GRACE_MS = 2 * 60 * 1000;

type AttemptRow = {
  id: string; order_id: string; account_id: string; gateway: string; status: string;
  amount: number | string; currency: string; provider_payment_id: string | null;
};

/** Re-fetches the MP payment (by id, else by external_reference) and applies it. True when the state advanced. */
async function refetchAndApply(attempt: AttemptRow, accountRow: Record<string, unknown>): Promise<boolean> {
  if (attempt.gateway !== "mercadopago") return false;
  const account = mapAccountRow(accountRow);
  const creds = getAccountCredentials(account.secretRef);
  if (!creds) return false;
  const payment = attempt.provider_payment_id
    ? await getMpPayment(creds.accessToken, attempt.provider_payment_id)
    : await findMpPaymentByReference(creds.accessToken, attempt.order_id, attempt.id);
  if (!payment || checkPaymentMatchesAttempt(payment, attempt)) return false;
  const payload = toApplyEventPayload(attempt.id, payment);
  if (!payload) return false;
  return (await applyPaymentEvent(payload)).applied;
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
  const cols = "id, order_id, account_id, gateway, status, amount, currency, provider_payment_id";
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
        recovered = Object.keys(acc).length > 0 && (await refetchAndApply(a, acc));
      } catch {
        totals.errors++; // gateway unreachable: still expire locally below only when it was not paid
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
      if (Object.keys(acc).length && (await refetchAndApply(a, acc))) totals.recovered++;
    } catch {
      totals.errors++;
    }
  }
  return totals;
}
