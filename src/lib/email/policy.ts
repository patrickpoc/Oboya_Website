import type { EmailPriority, EmailTemplate, OutboxRow } from "./types";

export const TEMPLATE_PRIORITY: Record<EmailTemplate, EmailPriority> = {
  deleted: 1, exported: 1,
  paymentReceived: 1, paymentPending: 2, paymentFailed: 2,
  rfqReceived: 2, quoted: 2, accepted: 2, invite: 2,
  staff_rfq_received: 2, staff_customer_action: 2,
  message: 3, digest: 3, staff_message: 3,
  expiring: 4,
  completeProfile: 5,
};

export const MAX_ATTEMPTS = 6;
const MIN = 60_000;
/** Delay after failed attempt n (1-based): 1 m, 5 m, 30 m, 2 h, 2 h. */
export const BACKOFF_MS = [1 * MIN, 5 * MIN, 30 * MIN, 120 * MIN, 120 * MIN];
export const DIGEST_WINDOW_MS = 10 * MIN;
const DIGESTABLE = new Set(["message", "quoted", "expiring"]);

function intEnv(raw: string | undefined, fallback: number, max: number) {
  const n = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback;
}

export function readBudget(env: Record<string, string | undefined> = process.env) {
  return {
    hourly: intEnv(env.EMAIL_HOURLY_BUDGET, 100, 5000),
    burst: intEnv(env.EMAIL_BURST_MAX, 20, 100),
  };
}

/** How many items one run may claim: bounded by the burst and what is left of the hourly budget. */
export function remainingSlots(sentLastHour: number, budget: { hourly: number; burst: number }) {
  return Math.max(0, Math.min(budget.burst, budget.hourly - sentLastHour));
}

export function nextAttempt(attempts: number, now: Date, permanent = false):
  { status: "failed" } | { status: "queued"; at: Date } {
  if (permanent || attempts >= MAX_ATTEMPTS) return { status: "failed" };
  const delay = BACKOFF_MS[Math.min(Math.max(attempts, 1), BACKOFF_MS.length) - 1];
  return { status: "queued", at: new Date(now.getTime() + delay) };
}

/** Stable per-window key so repeated events of the same kind collapse into one e-mail. */
export function windowDedupeKey(base: string, now: Date, windowMs = DIGEST_WINDOW_MS) {
  return `${base}:${Math.floor(now.getTime() / windowMs)}`;
}

/** Items for the same recipient and order reference (digestable templates) become one digest. */
export function groupForDigest(rows: OutboxRow[]): { singles: OutboxRow[]; digests: OutboxRow[][] } {
  const buckets = new Map<string, OutboxRow[]>();
  const singles: OutboxRow[] = [];
  for (const row of rows) {
    const ref = row.params?.reference;
    if (!ref || !DIGESTABLE.has(row.template)) { singles.push(row); continue; }
    const key = `${row.to_email.toLowerCase()}|${row.locale}|${ref}`;
    buckets.set(key, [...(buckets.get(key) ?? []), row]);
  }
  const digests: OutboxRow[][] = [];
  for (const group of buckets.values()) {
    if (group.length > 1) digests.push(group);
    else singles.push(group[0]);
  }
  return { singles, digests };
}
