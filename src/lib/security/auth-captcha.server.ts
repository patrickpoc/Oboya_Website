import "server-only";

import { isHostedRuntime } from "@/lib/security/runtime";

/**
 * Supabase Auth CAPTCHA (Turnstile) is ON: GoTrue verifies the token itself, so our routes only forward it
 * (tokens are single-use; verifying here too would burn it). On a hosted runtime a missing token is rejected early
 * without calling Supabase. Returns undefined when the request must be refused.
 */
export function captchaTokenFor(token: unknown): { ok: true; token: string | undefined } | { ok: false } {
  const t = typeof token === "string" && token.length > 0 && token.length <= 4096 ? token : undefined;
  if (!t && isHostedRuntime()) return { ok: false };
  return { ok: true, token: t };
}

/** GoTrue answers a missing/invalid captcha with code `captcha_failed` (HTTP 400). */
export function isCaptchaError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: unknown; message?: unknown };
  return e.code === "captcha_failed" || (typeof e.message === "string" && /captcha/i.test(e.message));
}
