import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { listHistory } from "@/lib/account/history.server";
import { EXPORT_COOLDOWN_MS } from "@/lib/account/privacy.shared";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";

export type ConsentState = {
  privacyVersion: string | null;
  marketing: { granted: boolean; at: string | null; version: string | null };
};

/** Latest privacy / marketing consents of the caller (RLS: own rows). */
export async function loadConsentState(supabase: SupabaseClient, userId: string): Promise<ConsentState> {
  const { data } = await supabase
    .from("customer_consents")
    .select("kind,version,granted,created_at")
    .eq("user_id", userId)
    .in("kind", ["privacy", "marketing"])
    .order("created_at", { ascending: false })
    .limit(40);
  const rows = data ?? [];
  const privacy = rows.find((r) => r.kind === "privacy" && r.granted);
  const marketing = rows.find((r) => r.kind === "marketing");
  return {
    privacyVersion: (privacy?.version as string) ?? null,
    marketing: {
      granted: marketing?.granted === true,
      at: marketing?.granted === true ? (marketing.created_at as string) : null,
      version: marketing?.granted === true ? (marketing.version as string) : null,
    },
  };
}

/** True when the user already exported in the last 24 h (state lives in the audit log, so it holds across instances). */
export async function exportedRecently(userId: string, now = Date.now()): Promise<boolean> {
  const { data } = await createServiceClient()
    .from("customer_audit_log")
    .select("id")
    .eq("actor_id", userId)
    .eq("action", "privacy.export")
    .gte("created_at", new Date(now - EXPORT_COOLDOWN_MS).toISOString())
    .limit(1);
  return (data?.length ?? 0) > 0;
}

type Row = Record<string, unknown>;
const pick = (r: Row, keys: string[]) => Object.fromEntries(keys.map((k) => [k, r[k] ?? null]));

/**
 * Personal-data export (LGPD art. 18 / GDPR art. 15 and 20). Read under the caller's RLS, so only their own and
 * their companies' data. Deliberately excludes internal staff notes, assignee ids, other members' e-mails and IP hashes.
 */
export async function buildExport(supabase: SupabaseClient, user: { id: string; email?: string | null; created_at?: string }) {
  const [profile, members, consents] = await Promise.all([
    supabase.from("customer_profiles").select("country_code,full_name,phone_e164,job_title,locale,notify_order_updates,notify_messages,marketing_opt_in,marketing_opt_in_at,created_at").eq("id", user.id).maybeSingle(),
    supabase.from("company_members").select("role,status,created_at,customer_companies(*)").eq("user_id", user.id),
    supabase.from("customer_consents").select("kind,version,granted,created_at").eq("user_id", user.id).order("created_at", { ascending: true }),
  ]);
  const companies = (members.data ?? []).map((m) => {
    const c = (Array.isArray(m.customer_companies) ? m.customer_companies[0] : m.customer_companies) as Row | null;
    return { role: m.role, status: m.status, joinedAt: m.created_at, company: c ? pick(c, ["id", "account_type", "legal_name", "trade_name", "country_code", "tax_id", "tax_id_type", "registration", "website", "phone_e164", "default_currency", "created_at"]) : null };
  });
  const companyIds = companies.map((c) => (c.company as Row | null)?.id as string | undefined).filter((x): x is string => !!x);

  const addresses = companyIds.length
    ? (await supabase.from("customer_addresses").select("company_id,label,kind,recipient_name,line1,line2,district,city,state_code,postal_code,country_code,phone_e164,is_default_billing,is_default_shipping").in("company_id", companyIds)).data ?? []
    : [];
  const orders = ((await supabase.from("customer_orders").select("id,reference,status,country_code,currency,contact_name,contact_email,contact_phone,billing_address,shipping_address,notes,quote_valid_until,accepted_at,closed_at,created_at").order("created_at", { ascending: false }).limit(1000)).data ?? []) as Row[];
  const ids = orders.map((o) => o.id as string);
  const [items, versions, events, messages] = ids.length
    ? await Promise.all([
        supabase.from("customer_order_items").select("order_id,sku,name,quantity,unit,unit_price,currency").in("order_id", ids),
        supabase.from("customer_quote_versions").select("order_id,version,status,currency,lines,total,customer_note,valid_until,published_at").in("order_id", ids),
        supabase.from("customer_order_events").select("order_id,kind,from_status,to_status,actor_type,created_at").in("order_id", ids),
        supabase.from("customer_order_messages").select("order_id,author_type,author_label,body,created_at").in("order_id", ids).order("created_at", { ascending: true }),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }];
  const by = (rows: Row[] | null, id: unknown) => (rows ?? []).filter((r) => r.order_id === id).map(({ order_id: _o, ...rest }) => { void _o; return rest; });
  const history = isServiceRoleConfigured() ? await listHistory().catch(() => []) : [];

  return {
    exportedAt: new Date().toISOString(),
    format: "oboya-customer-export/1",
    account: { email: user.email ?? null, createdAt: user.created_at ?? null },
    profile: profile.data ?? null,
    companies,
    addresses,
    orders: orders.map((o) => {
      const { id, ...rest } = o;
      return { ...rest, items: by(items.data as Row[], id), quoteVersions: by(versions.data as Row[], id), events: by(events.data as Row[], id), messages: by(messages.data as Row[], id) };
    }),
    quoteHistory: history,
    consents: consents.data ?? [],
  };
}
