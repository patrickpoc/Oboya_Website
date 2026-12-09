import type { AccountType, CompanyMemberRole } from "@/lib/account/types";
import { getCountryRule, validateAddress, validateDocument, documentsFor } from "@/lib/account/countries/registry";
import type { AdminAddressInput } from "./types";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID_RE.test(value);

const MEMBER_ROLES: CompanyMemberRole[] = ["owner", "admin", "buyer", "viewer"];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => Boolean(v) && typeof v === "object" && !Array.isArray(v);

function optStr(v: unknown, max: number): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  return s ? s.slice(0, max) : null;
}

export type CompanyPatch = {
  legalName?: string;
  tradeName?: string | null;
  website?: string | null;
  phoneE164?: string | null;
  defaultCurrency?: string | null;
  crmAccountId?: string | null;
  taxId?: string | null;
  /** Document id from the country registry when `taxId` is set. */
  documentId?: string;
  registration?: Record<string, string>;
};

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * Staff edit of company facts. Country and account type are frozen (they drive the document rules);
 * the primary document is validated against the country registry (S18).
 */
export function parseCompanyPatch(
  raw: unknown,
  ctx: { countryCode: string; accountType: AccountType }
): ParseResult<CompanyPatch> {
  if (!isObj(raw)) return { ok: false, error: "Invalid body" };
  const out: CompanyPatch = {};

  if (raw.legalName !== undefined) {
    const v = optStr(raw.legalName, 200);
    if (!v) return { ok: false, error: "legalName is required" };
    out.legalName = v;
  }
  for (const key of ["tradeName", "website", "crmAccountId"] as const) {
    if (raw[key] === undefined) continue;
    const v = optStr(raw[key], key === "website" ? 300 : 200);
    if (v === undefined) return { ok: false, error: `${key} must be a string` };
    out[key] = v;
  }
  if (raw.website && out.website && !/^https?:\/\/[^\s]+$/i.test(out.website)) {
    return { ok: false, error: "website must be an http(s) URL" };
  }
  if (raw.phoneE164 !== undefined) {
    const v = optStr(raw.phoneE164, 20);
    if (v === undefined || (v !== null && !/^\+[1-9]\d{6,14}$/.test(v))) {
      return { ok: false, error: "phoneE164 must be E.164" };
    }
    out.phoneE164 = v;
  }
  if (raw.defaultCurrency !== undefined) {
    const v = optStr(raw.defaultCurrency, 3);
    if (v === undefined || (v !== null && !/^[A-Z]{3}$/.test(v))) {
      return { ok: false, error: "defaultCurrency must be ISO 4217" };
    }
    out.defaultCurrency = v;
  }

  const rule = getCountryRule(ctx.countryCode);
  const docs = documentsFor(rule, ctx.accountType);
  if (raw.taxId !== undefined) {
    if (raw.taxId === null || raw.taxId === "") {
      out.taxId = null;
    } else {
      if (typeof raw.taxId !== "string" || typeof raw.documentId !== "string") {
        return { ok: false, error: "taxId requires documentId" };
      }
      const doc = docs.find((d) => d.id === raw.documentId && d.storage === "tax_id");
      if (!doc) return { ok: false, error: "Unknown document for this country" };
      const checked = validateDocument(rule, ctx.accountType, doc.id, raw.taxId);
      if (!checked.ok) return { ok: false, error: `Invalid ${doc.id}` };
      out.taxId = checked.value;
      out.documentId = doc.id;
    }
  }
  if (raw.registration !== undefined) {
    if (!isObj(raw.registration)) return { ok: false, error: "registration must be an object" };
    const extras: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw.registration)) {
      const doc = docs.find((d) => d.id === key && d.storage === "registration");
      if (!doc) return { ok: false, error: `Unknown registration field ${key}` };
      if (value === null || value === "") continue;
      if (typeof value !== "string") return { ok: false, error: `${key} must be a string` };
      const checked = validateDocument(rule, ctx.accountType, doc.id, value);
      if (!checked.ok) return { ok: false, error: `Invalid ${key}` };
      extras[key] = checked.value;
    }
    out.registration = extras;
  }
  if (Object.keys(out).length === 0) return { ok: false, error: "Nothing to update" };
  return { ok: true, value: out };
}

export function parseStatusAction(raw: unknown): ParseResult<"block" | "unblock"> {
  if (isObj(raw) && (raw.action === "block" || raw.action === "unblock")) return { ok: true, value: raw.action };
  return { ok: false, error: "action must be block or unblock" };
}

export function parseNoteBody(raw: unknown): ParseResult<string> {
  const body = isObj(raw) && typeof raw.body === "string" ? raw.body.trim() : "";
  if (body.length < 1 || body.length > 5000) return { ok: false, error: "Note must be 1–5000 characters" };
  return { ok: true, value: body };
}

export function parseMessageBody(raw: unknown): ParseResult<{ orderId: string; body: string }> {
  if (!isObj(raw) || !isUuid(raw.orderId)) return { ok: false, error: "orderId is required" };
  const body = typeof raw.body === "string" ? raw.body.trim() : "";
  if (body.length < 1 || body.length > 5000) return { ok: false, error: "Message must be 1–5000 characters" };
  return { ok: true, value: { orderId: raw.orderId, body } };
}

export type MemberPatch = { userId: string } & ({ role: CompanyMemberRole } | { remove: true });

export function parseMemberPatch(raw: unknown): ParseResult<MemberPatch> {
  if (!isObj(raw) || !isUuid(raw.userId)) return { ok: false, error: "userId is required" };
  if (raw.remove === true) return { ok: true, value: { userId: raw.userId, remove: true } };
  if (typeof raw.role === "string" && (MEMBER_ROLES as string[]).includes(raw.role)) {
    return { ok: true, value: { userId: raw.userId, role: raw.role as CompanyMemberRole } };
  }
  return { ok: false, error: "role or remove is required" };
}

export function parseInviteInput(raw: unknown): ParseResult<{ email: string; role: CompanyMemberRole }> {
  const email = isObj(raw) && typeof raw.email === "string" ? raw.email.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: "A valid e-mail is required" };
  if (!isObj(raw) || typeof raw.role !== "string" || !(MEMBER_ROLES as string[]).includes(raw.role)) return { ok: false, error: "role is required" };
  return { ok: true, value: { email, role: raw.role as CompanyMemberRole } };
}

/** Address create/update; validated against the company's country rule (S18). */
export function parseAddressInput(raw: unknown, countryCode: string): ParseResult<AdminAddressInput> {
  if (!isObj(raw)) return { ok: false, error: "Invalid body" };
  const kind = raw.kind === "billing" || raw.kind === "shipping" || raw.kind === "both" ? raw.kind : "both";
  const str = (key: string, max: number) => {
    const v = optStr(raw[key], max);
    return v === undefined ? null : v;
  };
  const value: AdminAddressInput = {
    label: str("label", 80),
    kind,
    recipientName: str("recipientName", 200),
    line1: str("line1", 200) ?? "",
    line2: str("line2", 200),
    district: str("district", 120),
    city: str("city", 120) ?? "",
    stateCode: str("stateCode", 40),
    postalCode: str("postalCode", 20),
    countryCode: countryCode.toUpperCase(),
    phoneE164: str("phoneE164", 20),
    isDefaultBilling: raw.isDefaultBilling === true && kind !== "shipping",
    isDefaultShipping: raw.isDefaultShipping === true && kind !== "billing",
  };
  if (value.phoneE164 && !/^\+[1-9]\d{6,14}$/.test(value.phoneE164)) {
    return { ok: false, error: "phoneE164 must be E.164" };
  }
  const bad = validateAddress(getCountryRule(countryCode), value);
  if (bad.length > 0) return { ok: false, error: `Invalid address fields: ${bad.join(", ")}` };
  return { ok: true, value };
}
