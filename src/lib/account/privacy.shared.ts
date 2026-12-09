/** Shared privacy helpers and limits. */

/** Versions are ISO dates (YYYY-MM-DD[...]), so a plain string compare orders them. */
export const isPrivacyOutdated = (stored: string | null | undefined, current: string) => !stored || stored < current;

export const EXPORT_COOLDOWN_MS = 24 * 60 * 60_000;
/** Account deletion requires a sign-in at most this old. */
export const RECENT_LOGIN_MS = 15 * 60_000;
export const isRecentLogin = (lastSignInAt: string | null | undefined, now = Date.now()) => {
  const t = lastSignInAt ? Date.parse(lastSignInAt) : NaN;
  return Number.isFinite(t) && now - t <= RECENT_LOGIN_MS;
};
