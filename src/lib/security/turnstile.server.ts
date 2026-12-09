import "server-only";
import { isHostedRuntime } from "@/lib/security/runtime";

/**
 * Verifies a Cloudflare Turnstile token. Without TURNSTILE_SECRET_KEY it is skipped (ok) only off-hosting
 * (local/dev/CI); on a hosted runtime a missing secret fails closed.
 */
export async function verifyTurnstile(token: unknown, ip?: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return !isHostedRuntime();
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  try {
    const form = new URLSearchParams({ secret, response: token });
    if (ip) form.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return false;
    return ((await res.json()) as { success?: boolean }).success === true;
  } catch {
    return false;
  }
}
