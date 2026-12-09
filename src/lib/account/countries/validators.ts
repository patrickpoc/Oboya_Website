/** Pure validators for tax ids, phones and postal codes. Shared by client (inline feedback) and server (source of truth). */

export const digitsOnly = (v: string) => v.replace(/\D+/g, "");
export const alnumUpper = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]+/g, "");

const allSame = (v: string) => /^(.)\1*$/.test(v);

/** CNPJ (numeric or the alphanumeric format used since 2026). Normalized: 14 uppercase alphanumerics. */
export function normalizeCnpj(v: string) {
  return alnumUpper(v);
}
export function isValidCnpj(raw: string): boolean {
  const v = normalizeCnpj(raw);
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(v) || allSame(v)) return false;
  const val = (c: string) => c.charCodeAt(0) - 48;
  const check = (base: string) => {
    const w = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = [...base].reduce((s, c, i) => s + val(c) * w[i], 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = check(v.slice(0, 12));
  const d2 = check(v.slice(0, 12) + d1);
  return v.endsWith(`${d1}${d2}`);
}

export function isValidCpf(raw: string): boolean {
  const v = digitsOnly(raw);
  if (v.length !== 11 || allSame(v)) return false;
  const check = (n: number) => {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += Number(v[i]) * (n + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return check(9) === Number(v[9]) && check(10) === Number(v[10]);
}

export function isValidEin(raw: string): boolean {
  return /^\d{9}$/.test(digitsOnly(raw)) && /^\d{2}-?\d{7}$/.test(raw.trim());
}

const USCC_CHARS = "0123456789ABCDEFGHJKLMNPQRTUWXY";
const USCC_WEIGHTS = [1, 3, 9, 27, 19, 26, 16, 17, 20, 29, 25, 13, 8, 24, 10, 30, 28];
/** China Unified Social Credit Code (GB 32100-2015). */
export function isValidUscc(raw: string): boolean {
  const v = alnumUpper(raw);
  if (!/^[0-9A-Z]{18}$/.test(v) || [...v].some((c) => !USCC_CHARS.includes(c))) return false;
  const sum = USCC_WEIGHTS.reduce((s, w, i) => s + w * USCC_CHARS.indexOf(v[i]), 0);
  const check = (31 - (sum % 31)) % 31;
  return USCC_CHARS[check] === v[17];
}

const RFC_DICT = "0123456789ABCDEFGHIJKLMN&OPQRSTUVWXYZ ";
/** Mexico RFC: 12 (persona moral) or 13 (persona fisica) chars, valid date and check digit. */
export function isValidRfc(raw: string): boolean {
  const v = raw.toUpperCase().replace(/[\s-]+/g, "");
  const m = /^([A-ZÑ&]{3,4})(\d{2})(\d{2})(\d{2})([A-Z0-9]{2})([0-9A])$/.exec(v);
  if (!m) return false;
  const month = Number(m[3]);
  const day = Number(m[4]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  if (v === "XAXX010101000" || v === "XEXX010101000") return true;
  const padded = v.length === 12 ? ` ${v}` : v;
  const body = padded.slice(0, 12).replace(/Ñ/g, "&");
  const sum = [...body].reduce((s, c, i) => s + RFC_DICT.indexOf(c) * (13 - i), 0);
  const r = 11 - (sum % 11);
  const expected = r === 11 ? "0" : r === 10 ? "A" : String(r);
  return expected === v[v.length - 1];
}

/** Format-only EU VAT patterns (VIES lookup is v2). Key = ISO country, prefix per `euVatPrefix`. */
const EU_VAT: Record<string, RegExp> = {
  AT: /^ATU\d{8}$/, BE: /^BE[01]\d{9}$/, BG: /^BG\d{9,10}$/, HR: /^HR\d{11}$/,
  CY: /^CY\d{8}[A-Z]$/, CZ: /^CZ\d{8,10}$/, DK: /^DK\d{8}$/, EE: /^EE\d{9}$/,
  FI: /^FI\d{8}$/, FR: /^FR[A-Z0-9]{2}\d{9}$/, DE: /^DE\d{9}$/, GR: /^EL\d{9}$/,
  HU: /^HU\d{8}$/, IE: /^IE(\d[A-Z0-9+*]\d{5}[A-Z]{1,2}|\d{7}[A-W][A-I]?)$/, IT: /^IT\d{11}$/,
  LV: /^LV\d{11}$/, LT: /^LT(\d{9}|\d{12})$/, LU: /^LU\d{8}$/, MT: /^MT\d{8}$/,
  NL: /^NL\d{9}B\d{2}$/, PL: /^PL\d{10}$/, PT: /^PT\d{9}$/, RO: /^RO\d{2,10}$/,
  SK: /^SK\d{10}$/, SI: /^SI\d{8}$/, ES: /^ES[A-Z0-9]\d{7}[A-Z0-9]$/, SE: /^SE\d{12}$/,
};
export const EU_COUNTRY_CODES = Object.keys(EU_VAT);
export const euVatPrefix = (country: string) => (country === "GR" ? "EL" : country);

export function normalizeEuVat(country: string, raw: string) {
  const v = alnumUpper(raw);
  const prefix = euVatPrefix(country);
  return v && !v.startsWith(prefix) ? prefix + v : v;
}
export function isValidEuVat(country: string, raw: string): boolean {
  const re = EU_VAT[country];
  return !!re && re.test(normalizeEuVat(country, raw));
}

/** E.164: "+" then 7-15 digits, no leading zero. Optional dial-code prefix check. */
export function isValidE164(v: string, dial?: string): boolean {
  if (!/^\+[1-9]\d{6,14}$/.test(v)) return false;
  return !dial || v.startsWith(dial);
}
/** Strips formatting; returns a "+..." candidate (callers still validate). */
export function normalizePhone(raw: string): string {
  const t = raw.trim();
  return (t.startsWith("+") ? "+" : "") + digitsOnly(t);
}
