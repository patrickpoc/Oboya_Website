import "server-only";

import { createHash } from "node:crypto";
import { accountRateLimited } from "@/lib/account/api.server";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";

/** Opaque key: bucket + truncated sha256 of the subject (IP or e-mail); no PII reaches the table. */
export function authRateLimitKey(bucket: string, subject: string): string {
  return `${bucket}:${createHash("sha256").update(subject.trim().toLowerCase()).digest("hex").slice(0, 40)}`;
}

/**
 * Shared fixed-window limiter (Postgres `bump_rate_limit`, service role only) for the auth routes, so the limit holds
 * across serverless instances. Counts the call; returns true when the caller is over the limit. Falls back to the
 * per-instance memory limiter when the service role is not configured or the RPC fails (never fails open entirely).
 */
export async function authRateLimited(bucket: string, subject: string, max: number, windowMs: number): Promise<boolean> {
  if (isServiceRoleConfigured()) {
    try {
      const { data, error } = await createServiceClient().rpc("bump_rate_limit", {
        p_key: authRateLimitKey(bucket, subject),
        p_window_seconds: Math.max(1, Math.round(windowMs / 1000)),
        p_max: max,
      });
      if (!error && typeof data === "boolean") return !data;
      console.error("auth rate limit rpc failed:", error?.code ?? "bad_result");
    } catch {
      console.error("auth rate limit rpc failed: exception");
    }
  }
  return accountRateLimited(bucket, subject, max, windowMs);
}
