import "server-only";

import { profileCompleteness } from "@/lib/account/countries";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CompanyMemberRole, CustomerAddress, CustomerCompany, CustomerProfile } from "@/lib/account/types";
import { createClient } from "@/lib/supabase/server";

export type AddressSnapshot = Omit<CustomerAddress, "id" | "companyId" | "label" | "isDefaultBilling" | "isDefaultShipping"> & {
  isDefaultBilling: boolean;
  isDefaultShipping: boolean;
};

/** Maps a `customer_companies` row (possibly wrapped in an array by an embedded select). */
export function mapCompanyRow(raw: unknown): CustomerCompany | null {
  const c = (Array.isArray(raw) ? raw[0] : raw) as Record<string, unknown> | null | undefined;
  return c
    ? {
        id: c.id as string, accountType: c.account_type as CustomerCompany["accountType"], legalName: c.legal_name as string,
        tradeName: (c.trade_name as string) ?? null, countryCode: c.country_code as string, taxId: (c.tax_id as string) ?? null,
        taxIdType: (c.tax_id_type as CustomerCompany["taxIdType"]) ?? null, taxIdLabel: (c.tax_id_label as string) ?? null,
        registration: (c.registration as Record<string, string>) ?? {}, website: (c.website as string) ?? null,
        phoneE164: (c.phone_e164 as string) ?? null, defaultCurrency: (c.default_currency as string) ?? null,
        status: c.status as CustomerCompany["status"], completedAt: (c.completed_at as string) ?? null,
      }
    : null;
}

const ROLE_RANK: Record<CompanyMemberRole, number> = { owner: 3, admin: 2, buyer: 1, viewer: 0 };

/**
 * The company a user acts for. Deterministic: memberships that can place orders (role >= buyer) first,
 * then the most recently joined (an accepted invite wins over an older own company), then id.
 */
export async function pickActiveMembership(
  supabase: SupabaseClient,
  userId: string
): Promise<{ role: CompanyMemberRole; company: CustomerCompany } | null> {
  const { data } = await supabase
    .from("company_members")
    .select("role, created_at, customer_companies(*)")
    .eq("user_id", userId)
    .eq("status", "active");
  const rows = (data ?? [])
    .map((m) => ({ role: m.role as CompanyMemberRole, at: String(m.created_at ?? ""), company: mapCompanyRow(m.customer_companies) }))
    .filter((m): m is { role: CompanyMemberRole; at: string; company: CustomerCompany } => !!m.company);
  rows.sort(
    (a, b) =>
      Number(ROLE_RANK[b.role] >= 1) - Number(ROLE_RANK[a.role] >= 1) ||
      b.at.localeCompare(a.at) ||
      a.company.id.localeCompare(b.company.id)
  );
  return rows[0] ? { role: rows[0].role, company: rows[0].company } : null;
}

/** The caller's active company and its addresses, read under RLS. */
export async function loadCheckoutSnapshot(userId: string, profile: CustomerProfile) {
  const supabase = await createClient();
  const company = (await pickActiveMembership(supabase, userId))?.company ?? null;

  let addresses: AddressSnapshot[] = [];
  if (company) {
    const { data: rows } = await supabase
      .from("customer_addresses")
      .select("kind,recipient_name,line1,line2,district,city,state_code,postal_code,country_code,phone_e164,is_default_billing,is_default_shipping")
      .eq("company_id", company.id);
    addresses = (rows ?? []).map((r) => ({
      kind: r.kind, recipientName: r.recipient_name, line1: r.line1, line2: r.line2, district: r.district, city: r.city,
      stateCode: r.state_code, postalCode: r.postal_code, countryCode: r.country_code, phoneE164: r.phone_e164,
      isDefaultBilling: !!r.is_default_billing, isDefaultShipping: !!r.is_default_shipping,
    }));
  }
  return { company, addresses, completeness: profileCompleteness(profile, company, addresses) };
}

/** Default (or first) address usable for the given purpose, as plain JSON for the order snapshot. */
export function pickAddress(addresses: AddressSnapshot[], purpose: "billing" | "shipping") {
  const ok = addresses.filter((a) => a.kind === purpose || a.kind === "both");
  const a = ok.find((x) => (purpose === "billing" ? x.isDefaultBilling : x.isDefaultShipping)) ?? ok[0];
  if (!a) return null;
  const { isDefaultBilling: _b, isDefaultShipping: _s, ...rest } = a;
  void _b; void _s;
  return rest;
}
