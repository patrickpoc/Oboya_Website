import "server-only";

import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mapCompanyRow } from "@/lib/account/checkout.server";
import { profileCompleteness } from "@/lib/account/countries";
import type {
  CompanyMemberRole, Completeness, CustomerAddress, CustomerCompany, CustomerProfile, TeamInvite, TeamMember,
} from "@/lib/account/types";
import { hashClientIpKeyed } from "@/lib/security/client-ip";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type Membership = { company: CustomerCompany; role: CompanyMemberRole };

/** The caller's active membership (a specific company when `companyId` is given), read under RLS. */
export async function loadMembership(
  supabase: SupabaseClient,
  userId: string,
  companyId?: string
): Promise<Membership | null> {
  let q = supabase
    .from("company_members")
    .select("role,customer_companies(*)")
    .eq("user_id", userId)
    .eq("status", "active");
  if (companyId) q = q.eq("company_id", companyId);
  const { data } = await q.order("created_at", { ascending: true }).limit(1).maybeSingle();
  const company = mapCompanyRow(data?.customer_companies);
  return company && data ? { company, role: data.role as CompanyMemberRole } : null;
}

export function mapAddressRow(r: Record<string, unknown>): CustomerAddress {
  return {
    id: r.id as string, companyId: r.company_id as string, label: (r.label as string) ?? null,
    kind: r.kind as CustomerAddress["kind"], recipientName: (r.recipient_name as string) ?? null,
    line1: r.line1 as string, line2: (r.line2 as string) ?? null, district: (r.district as string) ?? null,
    city: r.city as string, stateCode: (r.state_code as string) ?? null, postalCode: (r.postal_code as string) ?? null,
    countryCode: r.country_code as string, phoneE164: (r.phone_e164 as string) ?? null,
    isDefaultBilling: !!r.is_default_billing, isDefaultShipping: !!r.is_default_shipping,
  };
}

export async function loadAddresses(supabase: SupabaseClient, companyId: string): Promise<CustomerAddress[]> {
  const { data } = await supabase
    .from("customer_addresses")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: true });
  return (data ?? []).map((r) => mapAddressRow(r as Record<string, unknown>));
}

/** Page data: membership, address book and completeness for the caller's active company. */
export async function loadAccountCompany(userId: string, profile: CustomerProfile) {
  const supabase = await createClient();
  const membership = await loadMembership(supabase, userId);
  const addresses = membership ? await loadAddresses(supabase, membership.company.id) : [];
  return { membership, addresses, completeness: profileCompleteness(profile, membership?.company ?? null, addresses) };
}

/**
 * Recomputes completeness after a company/address write and keeps `completed_at` in sync (service role: buyers
 * cannot update the company row). Never throws.
 */
export async function refreshCompleteness(
  supabase: SupabaseClient,
  profile: CustomerProfile,
  userId: string,
  companyId: string
): Promise<Completeness> {
  const membership = await loadMembership(supabase, userId, companyId);
  const addresses = membership ? await loadAddresses(supabase, companyId) : [];
  const completeness = profileCompleteness(profile, membership?.company ?? null, addresses);
  try {
    if (membership && isServiceRoleConfigured() && !!membership.company.completedAt !== completeness.complete) {
      await createServiceClient()
        .from("customer_companies")
        .update({ completed_at: completeness.complete ? new Date().toISOString() : null })
        .eq("id", companyId);
    }
  } catch {
    /* completeness is recomputed on every read; the column is informational */
  }
  return completeness;
}

/** Append-only audit trail (service role). Never throws; stores field names, never values. */
export async function auditAccount(entry: {
  userId: string;
  companyId: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  meta?: Record<string, unknown>;
  ipKey?: string;
}) {
  try {
    if (!isServiceRoleConfigured()) return;
    let ipHash: string | null = null;
    try { ipHash = entry.ipKey ? hashClientIpKeyed(entry.ipKey) : null; } catch { /* optional */ }
    await createServiceClient().from("customer_audit_log").insert({
      actor_type: "customer", actor_id: entry.userId, company_id: entry.companyId, action: entry.action,
      target_type: entry.targetType ?? null, target_id: entry.targetId ?? null, meta: entry.meta ?? {}, ip_hash: ipHash,
    });
  } catch {
    /* audit failures must not break the request */
  }
}

/* ------------------------------ team / invites ----------------------------- */

export const newInviteToken = () => randomBytes(32).toString("base64url");
export const hashInviteToken = (token: string) => createHash("sha256").update(token).digest("hex");
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
export const isInviteToken = (v: string) => TOKEN_RE.test(v);

/** Members (names/e-mails via service role, e-mails only for owner/admin viewers) and pending invites. */
export async function loadTeam(
  supabase: SupabaseClient,
  userId: string,
  companyId: string,
  viewerRole: CompanyMemberRole
): Promise<{ members: TeamMember[]; invites: TeamInvite[] }> {
  const manager = viewerRole === "owner" || viewerRole === "admin";
  const { data: rows } = await supabase
    .from("company_members")
    .select("user_id,role,created_at")
    .eq("company_id", companyId)
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(100);
  const list = rows ?? [];
  const names = new Map<string, string | null>();
  const emails = new Map<string, string | null>();
  if (list.length && isServiceRoleConfigured()) {
    const admin = createServiceClient();
    const ids = list.map((r) => r.user_id as string);
    const { data: profiles } = await admin.from("customer_profiles").select("id,full_name").in("id", ids);
    for (const p of profiles ?? []) names.set(p.id as string, (p.full_name as string) ?? null);
    if (manager) {
      await Promise.all(ids.map(async (id) => {
        const { data } = await admin.auth.admin.getUserById(id);
        emails.set(id, data?.user?.email ?? null);
      }));
    }
  }
  const members: TeamMember[] = list.map((r) => ({
    userId: r.user_id as string, name: names.get(r.user_id as string) ?? null, email: emails.get(r.user_id as string) ?? null,
    role: r.role as CompanyMemberRole, isSelf: r.user_id === userId, since: r.created_at as string,
  }));

  let invites: TeamInvite[] = [];
  if (manager) {
    const { data } = await supabase
      .from("company_invites")
      .select("id,email,role,expires_at,created_at")
      .eq("company_id", companyId)
      .is("accepted_at", null)
      .order("created_at", { ascending: false })
      .limit(100);
    const now = Date.now();
    invites = (data ?? []).map((i) => ({
      id: i.id as string, email: i.email as string, role: i.role as CompanyMemberRole,
      expiresAt: i.expires_at as string, createdAt: i.created_at as string, expired: new Date(i.expires_at as string).getTime() <= now,
    }));
  }
  return { members, invites };
}

export type InviteInspection =
  | { state: "ok"; company: string; role: CompanyMemberRole }
  | { state: "invalid" | "expired" | "used" }
  | { state: "mismatch"; maskedEmail: string };

const maskEmail = (e: string) => {
  const [u, d = ""] = e.split("@");
  return `${u.slice(0, 1)}***@${d}`;
};

/** Looks the invite up by token hash (service role) and compares with the signed-in, verified e-mail. */
export async function inspectInvite(token: string, userEmail: string | null | undefined): Promise<InviteInspection> {
  if (!isInviteToken(token) || !isServiceRoleConfigured()) return { state: "invalid" };
  const { data } = await createServiceClient()
    .from("company_invites")
    .select("email,role,expires_at,accepted_at,customer_companies(legal_name,trade_name)")
    .eq("token_hash", hashInviteToken(token))
    .maybeSingle();
  if (!data) return { state: "invalid" };
  if (data.accepted_at) return { state: "used" };
  if (new Date(data.expires_at as string).getTime() <= Date.now()) return { state: "expired" };
  if (!userEmail || (data.email as string) !== userEmail.trim().toLowerCase()) return { state: "mismatch", maskedEmail: maskEmail(data.email as string) };
  const co = (Array.isArray(data.customer_companies) ? data.customer_companies[0] : data.customer_companies) as { legal_name?: string; trade_name?: string | null } | null;
  return { state: "ok", company: co?.trade_name || co?.legal_name || "", role: data.role as CompanyMemberRole };
}
