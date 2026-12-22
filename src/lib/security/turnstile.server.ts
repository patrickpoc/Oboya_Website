import "server-only";
import { isHostedRuntime } from "@/lib/security/runtime";
import { allowedSiteHostnames } from "@/lib/security/site-origin";

/** Per-widget Turnstile actions (must match the `action` passed to the client widget). */
export type TurnstileAction = "send-code" | "account-signin" | "admin-signin" | "admin-forgot" | "admin-password" | "account-password" | "rfq";

/**
 * Verifies a Cloudflare Turnstile token ourselves. Only for flows Supabase Auth does not see (anonymous RFQ); auth
 * flows forward the token to Supabase Auth CAPTCHA instead (tokens are single-use). Checks success, the hostname
 * (our site hosts) and the widget action. Without TURNSTILE_SECRET_KEY it is skipped (ok) only off-hosting
 * (local/dev/CI); on a hosted runtime a missing secret fails closed.
 */
export async function verifyTurnstile(token: unknown, ip: string | undefined, expectedAction: TurnstileAction): Promise<boolean> {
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
    const data = (await res.json()) as { success?: boolean; hostname?: string; action?: string };
    if (data.success !== true) return false;
    if (data.action !== expectedAction) return false;
    const host = typeof data.hostname === "string" ? data.hostname.toLowerCase() : "";
    return allowedSiteHostnames().has(host);
  } catch {
    return false;
  }
}
