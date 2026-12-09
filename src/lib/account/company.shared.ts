import { z } from "zod";
import {
  documentsFor, getCountryRule, normalizePhone, validateAddress, validateDocument, validatePhone,
  type CountryRule,
} from "@/lib/account/countries";
import type { AccountType, AddressKind, CompanyMemberRole, TaxIdType } from "@/lib/account/types";

/** Pure role/validation rules shared by the account APIs (source of truth) and the forms (inline feedback). */

export const MEMBER_ROLES: CompanyMemberRole[] = ["owner", "admin", "buyer", "viewer"];
export const isMemberRole = (v: unknown): v is CompanyMemberRole => MEMBER_ROLES.includes(v as CompanyMemberRole);

export const canEditCompany = (role: CompanyMemberRole | null | undefined) => role === "owner" || role === "admin";
export const canManageTeam = canEditCompany;
export const canEditAddresses = (role: CompanyMemberRole | null | undefined) =>
  role === "owner" || role === "admin" || role === "buyer";

/** Owners hand out any role; admins only non-owner roles (the DB trigger enforces the same). */
export const canAssignRole = (actor: CompanyMemberRole | null | undefined, target: CompanyMemberRole) =>
  actor === "owner" || (actor === "admin" && target !== "owner");
/** Whether `actor` may change or remove a member currently holding `memberRole`. */
export const canModifyMember = (actor: CompanyMemberRole | null | undefined, memberRole: CompanyMemberRole) =>
  actor === "owner" || (actor === "admin" && memberRole !== "owner");

export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).regex(EMAIL_RE),
  role: z.enum(["owner", "admin", "buyer", "viewer"]),
});

export type Fail = { ok: false; fields: string[] };
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max + 1) : "");

export type CompanyUpdate = {
  account_type: AccountType;
  legal_name: string;
  trade_name: string | null;
  website: string | null;
  phone_e164: string | null;
  tax_id: string | null;
  tax_id_type: TaxIdType | null;
  tax_id_label: string | null;
  registration: Record<string, string>;
};

/** Normalizes and validates the company form against the country rule. */
export function parseCompanyInput(
  rule: CountryRule,
  input: Record<string, unknown>
): { ok: true; value: CompanyUpdate } | Fail {
  const bad: string[] = [];
  const accountType = input.accountType as AccountType;
  if (!rule.accountTypes.includes(accountType)) return { ok: false, fields: ["accountType"] };

  const legalName = str(input.legalName, 200);
  if (!legalName || legalName.length > 200) bad.push("legalName");
  const tradeName = str(input.tradeName, 200);
  if (tradeName.length > 200) bad.push("tradeName");
  let website = str(input.website, 300);
  if (website) {
    if (!/^https?:\/\//i.test(website)) website = `https://${website}`;
    try {
      const u = new URL(website);
      if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".") || website.length > 300) bad.push("website");
    } catch {
      bad.push("website");
    }
  }
  let phone: string | null = null;
  const rawPhone = str(input.phone, 32);
  if (rawPhone) {
    phone = normalizePhone(rawPhone);
    if (!validatePhone(rule, phone)) bad.push("phone");
  }

  const docsIn = (input.documents && typeof input.documents === "object" ? input.documents : {}) as Record<string, unknown>;
  let taxId: string | null = null;
  let taxIdType: TaxIdType | null = null;
  let taxIdLabel: string | null = null;
  const registration: Record<string, string> = {};
  for (const d of documentsFor(rule, accountType)) {
    const raw = str(docsIn[d.id], 80);
    if (!raw) {
      if (d.required === true) bad.push(`document:${d.id}`);
      continue;
    }
    const r = validateDocument(rule, accountType, d.id, raw);
    if (!r.ok) {
      bad.push(`document:${d.id}`);
      continue;
    }
    if (d.storage === "tax_id") {
      taxId = r.value;
      taxIdType = d.taxIdType;
      if (d.taxIdType === "other") {
        taxIdLabel = str(input.taxIdLabel, 40) || null;
        if (taxIdLabel && taxIdLabel.length > 40) bad.push("taxIdLabel");
      }
    } else registration[d.id] = r.value;
  }
  if (bad.length) return { ok: false, fields: bad };
  return {
    ok: true,
    value: {
      account_type: accountType,
      legal_name: legalName,
      trade_name: tradeName || null,
      website: website || null,
      phone_e164: phone,
      tax_id: taxId,
      tax_id_type: taxIdType,
      tax_id_label: taxIdLabel,
      registration,
    },
  };
}

export type AddressWrite = {
  label: string | null;
  kind: AddressKind;
  recipient_name: string | null;
  line1: string;
  line2: string | null;
  district: string | null;
  city: string;
  state_code: string | null;
  postal_code: string | null;
  country_code: string;
  phone_e164: string | null;
  is_default_billing: boolean;
  is_default_shipping: boolean;
  validated_rule_version: string;
};

/** Address book entry in the company country's format (postal pattern, state list, district). */
export function parseAddressInput(
  countryCode: string,
  input: Record<string, unknown>
): { ok: true; value: AddressWrite } | Fail {
  const rule = getCountryRule(countryCode);
  const kind = input.kind;
  if (kind !== "billing" && kind !== "shipping" && kind !== "both") return { ok: false, fields: ["kind"] };
  let postal = str(input.postalCode, 20).toUpperCase();
  if (rule.code === "BR" && /^\d{8}$/.test(postal)) postal = `${postal.slice(0, 5)}-${postal.slice(5)}`;
  const f = {
    label: str(input.label, 80), recipient: str(input.recipientName, 200), line1: str(input.line1, 200),
    line2: str(input.line2, 200), district: str(input.district, 120), city: str(input.city, 120),
    state: str(input.stateCode, 40).toUpperCase(),
  };
  const bad = validateAddress(rule, { line1: f.line1, city: f.city, stateCode: f.state, postalCode: postal, district: f.district, countryCode: rule.code });
  if (f.label.length > 80) bad.push("label");
  if (f.recipient.length > 200) bad.push("recipientName");
  if (f.line1.length > 200) bad.push("line1");
  if (f.line2.length > 200) bad.push("line2");
  if (f.district.length > 120) bad.push("district");
  if (f.city.length > 120) bad.push("city");
  if (rule.address.states === "free" && f.state.length > 40) bad.push("stateCode");
  let phone: string | null = null;
  const rawPhone = str(input.phone, 32);
  if (rawPhone) {
    phone = normalizePhone(rawPhone);
    if (!validatePhone(rule, phone)) bad.push("phone");
  }
  if (bad.length) return { ok: false, fields: Array.from(new Set(bad)) };
  return {
    ok: true,
    value: {
      label: f.label || null, kind, recipient_name: f.recipient || null, line1: f.line1, line2: f.line2 || null,
      district: f.district || null, city: f.city, state_code: f.state || null, postal_code: postal || null,
      country_code: rule.code, phone_e164: phone,
      is_default_billing: input.isDefaultBilling === true && kind !== "shipping",
      is_default_shipping: input.isDefaultShipping === true && kind !== "billing",
      validated_rule_version: rule.version,
    },
  };
}

/** Resolves a `?focus=` value to the id of the field to scroll to. */
export function focusTarget(focus: string | undefined, docIds: string[]): string | null {
  if (!focus) return null;
  if (focus === "document" || focus.startsWith("document:")) {
    const id = focus.startsWith("document:") ? focus.slice(9) : docIds[0];
    return id ? `acct-doc-${id}` : null;
  }
  return ["legalName", "accountType"].includes(focus) ? `acct-${focus}` : null;
}
