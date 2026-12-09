/** Static privacy facts shown in /account/privacy and /api/account/privacy/info (copy lives in messages `account.privacy`). */

export const DATA_HOSTING = { provider: "Supabase", region: "us-west-2", location: "US" } as const;
export const SUPABASE_DPA_URL = "https://supabase.com/legal/customer-resources/data-processing-addendum";

/** Processors (operators). Descriptions are i18n keys `account.privacy.processors.<id>`. */
export const PRIVACY_PROCESSORS = [
  { id: "supabase", name: "Supabase (US)" },
  { id: "simply", name: "Simply.com (DK)" },
  { id: "cloudflare", name: "Cloudflare Turnstile" },
  { id: "vercel", name: "Vercel" },
  { id: "crm", name: "CRM" },
] as const;

/** Versions are ISO dates (YYYY-MM-DD[...]), so a plain string compare orders them. */
export const isPrivacyOutdated = (stored: string | null | undefined, current: string) => !stored || stored < current;

export const EXPORT_COOLDOWN_MS = 24 * 60 * 60_000;
/** Account deletion requires a sign-in at most this old. */
export const RECENT_LOGIN_MS = 15 * 60_000;
export const isRecentLogin = (lastSignInAt: string | null | undefined, now = Date.now()) => {
  const t = lastSignInAt ? Date.parse(lastSignInAt) : NaN;
  return Number.isFinite(t) && now - t <= RECENT_LOGIN_MS;
};
