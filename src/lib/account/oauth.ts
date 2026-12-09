import { safeAccountNext } from "@/lib/security/account-next";

export const OAUTH_PROVIDERS = { google: "google", microsoft: "azure" } as const;
export type OAuthProviderKey = keyof typeof OAUTH_PROVIDERS;

/** redirectTo is always our own origin + callback path; `next` goes through the allow-list. */
export function accountCallbackUrl(origin: string, next: string, locale: string): string {
  return `${origin}/auth/account/callback?next=${encodeURIComponent(safeAccountNext(next, locale))}`;
}
