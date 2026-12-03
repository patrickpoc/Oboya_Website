/**
 * Internal path ("/x", not "//") or https URL. Anything containing whitespace, control
 * characters or a backslash, and every other scheme, returns the fallback.
 */
export function sanitizeCmsHref(value: unknown, fallback: string, max = 500): string {
  if (typeof value !== "string") return fallback;
  const v = value.trim();
  if (!v || v.length > max || /[\s\x00-\x1f\\]/.test(v)) return fallback;
  return /^\/(?!\/)/.test(v) || /^https:\/\/[^/]/i.test(v) ? v : fallback;
}
