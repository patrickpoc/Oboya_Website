import "server-only";

import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";

const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_IP = 5;
const MAX_PER_EMAIL = 3;

type RateLimitResult = { ok: true } | { ok: false; error: string };

const MAX_GLOBAL_FORMS = 1000;

/** Exact head counts per form type (no row fetch, no user input in filter strings) plus a global brake. */
export async function assertFormRateLimit(input: {
  type: "contact" | "quote";
  email: string;
  ipHash: string;
}): Promise<RateLimitResult> {
  if (!isSupabaseConfigured() || !isServiceRoleConfigured()) {
    return { ok: true };
  }

  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  const admin = createServiceClient();
  // Stored e-mails keep the visitor's casing; match the typed and the lower-cased form (no ilike wildcards).
  const trimmed = input.email.trim();
  const emailVariants = [...new Set([trimmed, trimmed.toLowerCase()])];
  const base = () =>
    admin
      .from("cms_form_submissions")
      .select("id", { count: "exact", head: true })
      .eq("type", input.type)
      .gte("created_at", since);

  const [global, byEmail, byIp] = await Promise.all([
    base(),
    base().in("data->>email", emailVariants),
    base().eq("data->meta->>ipHash", input.ipHash),
  ]);

  const failure = global.error ?? byEmail.error ?? byIp.error;
  if (failure) {
    console.error("Rate limit lookup failed:", failure.code ?? "db_error");
    return { ok: false, error: "Too many requests. Please try again later." };
  }
  if (
    (global.count ?? 0) > MAX_GLOBAL_FORMS ||
    (byEmail.count ?? 0) >= MAX_PER_EMAIL ||
    (byIp.count ?? 0) >= MAX_PER_IP
  ) {
    return { ok: false, error: "Too many requests. Please try again later." };
  }

  return { ok: true };
}

/**
 * Known, accepted limitation: the counts are read before the insert (check-then-insert), so concurrent requests
 * can briefly exceed the limits. An atomic counter needs a migration and is out of scope. The global brake is
 * deliberately high (300 / 10 min) to limit lockout risk. Recommended: also add a Vercel WAF rate-limit rule on
 * `/api/careers/*`.
 */
const MAX_GLOBAL_CAREERS = 300;

/** Exact head counts (no row fetch, no user input in filter strings) plus a global brake. */
export async function assertCareersApplyRateLimit(input: {
  email: string;
  ipHash: string;
}): Promise<RateLimitResult> {
  if (!isSupabaseConfigured() || !isServiceRoleConfigured()) return { ok: true };

  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  const admin = createServiceClient();
  const base = () =>
    admin
      .from("cms_job_applications")
      .select("id", { count: "exact", head: true })
      .eq("source", "website")
      .gte("created_at", since);

  const [global, byEmail, byIp] = await Promise.all([
    base(),
    base().eq("email", input.email.trim().toLowerCase()),
    base().eq("extra->meta->>ipHash", input.ipHash),
  ]);

  const failure = global.error ?? byEmail.error ?? byIp.error;
  if (failure) {
    console.error("Careers rate limit lookup failed:", failure.code ?? "db_error");
    return { ok: false, error: "Too many requests. Please try again later." };
  }
  if (
    (global.count ?? 0) > MAX_GLOBAL_CAREERS ||
    (byEmail.count ?? 0) >= MAX_PER_EMAIL ||
    (byIp.count ?? 0) >= MAX_PER_IP
  ) {
    return { ok: false, error: "Too many requests. Please try again later." };
  }
  return { ok: true };
}

const memoryBuckets = new Map<string, { count: number; resetAt: number }>();
const MAX_BUCKETS = 10_000;
let lastSweep = 0;

/** Fixed-window in-memory limiter (per server instance, not global). Counts the call. */
export function checkInMemoryRateLimit(
  key: string,
  opts: { max: number; windowMs: number },
  now = Date.now()
): { ok: true } | { ok: false; retryAfterSeconds: number } {
  if (now - lastSweep >= 1000 || memoryBuckets.size >= MAX_BUCKETS) {
    lastSweep = now;
    for (const [k, b] of memoryBuckets) if (b.resetAt <= now) memoryBuckets.delete(k);
  }
  let bucket = memoryBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    // Full map of live keys: treat new keys as limited rather than grow without bound.
    if (!bucket && memoryBuckets.size >= MAX_BUCKETS) {
      return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil(opts.windowMs / 1000)) };
    }
    bucket = { count: 0, resetAt: now + opts.windowMs };
  }
  bucket.count += 1;
  memoryBuckets.set(key, bucket);
  if (bucket.count > opts.max) {
    return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  return { ok: true };
}

export function resetInMemoryRateLimitsForTests() {
  memoryBuckets.clear();
  lastSweep = 0;
}
