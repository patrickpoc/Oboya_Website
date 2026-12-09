import { WORLD_COUNTRIES, getWorldCountryByCode } from "@/lib/contact/world-countries";

/** Country that owns a shared calling code when nothing else disambiguates it. */
const PRIMARY: Record<string, string> = { "+1": "US", "+7": "RU", "+39": "IT", "+44": "GB", "+61": "AU", "+212": "MA", "+262": "RE", "+590": "GP" };
const DIALS = Array.from(new Set(WORLD_COUNTRIES.map((c) => c.dial))).sort((a, b) => b.length - a.length);

export type PhoneParts = { country: string; dial: string; national: string };

export const digitsOf = (v: string) => v.replace(/\D/g, "");

/** "+<dial><national>" from a calling code and what the user typed (trunk zeros dropped). "" when there is no number. */
export function buildE164(dial: string, national: string): string {
  const digits = digitsOf(national).replace(/^0+/, "");
  return digits ? `${dial}${digits}` : "";
}

/**
 * Splits an E.164 value into country + national digits. `preferred` wins when it shares the calling code (e.g. +1 → CA).
 * Values without "+" are treated as national numbers of `preferred`.
 */
export function splitE164(value: string, preferred?: string): PhoneParts | null {
  const v = value.trim();
  const fallback = preferred && getWorldCountryByCode(preferred) ? preferred : "";
  if (!v.startsWith("+")) {
    const c = getWorldCountryByCode(fallback);
    return c ? { country: c.code, dial: c.dial, national: digitsOf(v) } : null;
  }
  const digits = digitsOf(v);
  const dial = DIALS.find((d) => digits.startsWith(d.slice(1)));
  if (!dial) return null;
  const country = fallback && getWorldCountryByCode(fallback)?.dial === dial ? fallback : (PRIMARY[dial] ?? WORLD_COUNTRIES.find((c) => c.dial === dial)!.code);
  return { country, dial, national: digits.slice(dial.length - 1) };
}
