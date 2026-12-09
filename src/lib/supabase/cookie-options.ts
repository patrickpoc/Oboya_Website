import { isHostedRuntime } from "@/lib/security/runtime";

/**
 * Supabase auth cookie attributes for server-side clients (route handlers, middleware).
 * Secure on hosted runtimes, SameSite=Lax. HttpOnly is NOT set on purpose: the OTP flow calls verifyOtp from the
 * browser client, which must read/write the session cookie (accepted risk, see plans/customer-accounts.md).
 */
export function supabaseCookieOptions() {
  return { path: "/", sameSite: "lax" as const, secure: isHostedRuntime() };
}
