import { normalizePhone, validatePhone, type CountryRule } from "@/lib/account/countries";

export const PROFILE_LOCALES = ["en", "pt-BR", "es", "zh-CN"] as const;
export type ProfileLocale = (typeof PROFILE_LOCALES)[number];

export type ProfilePatch = { full_name?: string | null; phone_e164?: string | null; locale?: ProfileLocale; notify_messages?: boolean };

/** Validates the personal-data form on the server (phone must be E.164 and match the country calling code). */
export function parseProfileInput(
  rule: CountryRule,
  body: Record<string, unknown>
): { ok: true; value: ProfilePatch } | { ok: false; fields: string[] } {
  const fields: string[] = [];
  const value: ProfilePatch = {};
  // Partial updates: a key that is absent from the body is left untouched (never nulled).
  if (body.fullName !== undefined) {
    const name = typeof body.fullName === "string" ? body.fullName.trim().replace(/\s+/g, " ") : "";
    if (name.length > 200) fields.push("fullName");
    value.full_name = name || null;
  }
  if (body.phone !== undefined) {
    const rawPhone = typeof body.phone === "string" ? body.phone.trim() : "";
    const phone = rawPhone ? normalizePhone(rawPhone) : "";
    if (phone && !validatePhone(rule, phone)) fields.push("phone");
    value.phone_e164 = phone || null;
  }
  if (body.locale !== undefined) {
    if (PROFILE_LOCALES.includes(body.locale as ProfileLocale)) value.locale = body.locale as ProfileLocale;
    else fields.push("locale");
  }
  if (body.notifyMessages !== undefined) {
    if (typeof body.notifyMessages === "boolean") value.notify_messages = body.notifyMessages;
    else fields.push("notifyMessages");
  }
  return fields.length ? { ok: false, fields } : { ok: true, value };
}
