import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { AccountType, CompanyMemberRole, CustomerAddress, OrderStatus, TaxIdType } from "@/lib/account/types";
import { documentsFor, getCountryRule, maskTaxId } from "@/lib/account/countries/registry";
import { profileCompleteness } from "@/lib/account/countries/completeness";
import { isOpenOrder } from "@/lib/account/order-lifecycle";
import { hashInviteToken, newInviteToken } from "@/lib/account/company.server";
import { enqueueEmail } from "@/lib/email/enqueue.server";
import { addAuditLogDurable } from "@/lib/cms/server/audit-logs.server";
import type { CmsUser } from "@/lib/cms/types";
import { createServiceClient } from "@/lib/supabase/admin";
import { notifyStaffMessage } from "@/lib/cms/server/order-notify.server";
import { maskEmail } from "@/lib/cms/customers/csv";
import {
  applyCustomerListFilters,
  customerSearchTerms,
  escapeIlike,
  type CustomerListQuery,
} from "@/lib/cms/customers/list-query";
import type {
  AdminActivityItem,
  AdminAddressInput,
  AdminCustomerDetail,
  AdminCustomerInvite,
  AdminCustomerMember,
  AdminCustomerMessage,
  AdminCustomerNote,
  AdminCustomerOrder,
  AdminCustomerRow,
  AdminLegacySubmission,
  AdminQuoteVersion,
} from "@/lib/cms/customers/types";
import type { CompanyPatch, MemberPatch } from "@/lib/cms/customers/validation";

/** Staff reads use the service role after `cmsGuard("customers")`; customers' RLS never applies here. */
const db = (): SupabaseClient => createServiceClient();

const ID_CAP = 1000;

type CompanyRow = {
  id: string;
  account_type: AccountType;
  legal_name: string;
  trade_name: string | null;
  country_code: string;
  tax_id: string | null;
  tax_id_type: TaxIdType | null;
  tax_id_label: string | null;
  registration: Record<string, string> | null;
  website: string | null;
  phone_e164: string | null;
  default_currency: string | null;
  status: "active" | "blocked";
  crm_account_id: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

const COMPANY_COLUMNS =
  "id, account_type, legal_name, trade_name, country_code, tax_id, tax_id_type, tax_id_label, registration, website, phone_e164, default_currency, status, crm_account_id, completed_at, created_at, updated_at";

export class CustomerServiceError extends Error {
  constructor(
    public readonly status: 404 | 409 | 422,
    message: string
  ) {
    super(message);
  }
}

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

type Stats = { members: number; orders: number; openOrders: number; lastOrderAt: string | null };

async function statsFor(ids: string[]): Promise<Map<string, Stats>> {
  const stats = new Map<string, Stats>();
  if (ids.length === 0) return stats;
  for (const id of ids) stats.set(id, { members: 0, orders: 0, openOrders: 0, lastOrderAt: null });
  const [members, orders] = await Promise.all([
    db().from("company_members").select("company_id").in("company_id", ids).eq("status", "active"),
    db()
      .from("customer_orders")
      .select("company_id, status, created_at")
      .in("company_id", ids)
      .order("created_at", { ascending: false })
      .limit(5000),
  ]);
  fail(members.error);
  fail(orders.error);
  for (const m of (members.data ?? []) as { company_id: string }[]) {
    const s = stats.get(m.company_id);
    if (s) s.members += 1;
  }
  for (const o of (orders.data ?? []) as { company_id: string; status: OrderStatus; created_at: string }[]) {
    const s = stats.get(o.company_id);
    if (!s) continue;
    s.orders += 1;
    if (isOpenOrder(o.status)) s.openOrders += 1;
    if (!s.lastOrderAt || o.created_at > s.lastOrderAt) s.lastOrderAt = o.created_at;
  }
  return stats;
}

function toRow(row: CompanyRow, stats: Stats | undefined): AdminCustomerRow {
  return {
    id: row.id,
    accountType: row.account_type,
    legalName: row.legal_name,
    tradeName: row.trade_name,
    countryCode: row.country_code,
    taxIdMasked: maskTaxId(row.tax_id),
    taxIdType: row.tax_id_type,
    taxIdLabel: row.tax_id_label,
    status: row.status,
    complete: Boolean(row.completed_at),
    memberCount: stats?.members ?? 0,
    openOrderCount: stats?.openOrders ?? 0,
    orderCount: stats?.orders ?? 0,
    lastActivityAt: row.updated_at,
    createdAt: row.created_at,
    crmAccountId: row.crm_account_id,
  };
}

const uniq = (values: (string | null | undefined)[]) =>
  [...new Set(values.filter((v): v is string => Boolean(v)))].slice(0, ID_CAP);

/** Company ids matched through related tables (member names, order/invite e-mails). */
async function relatedMatchIds(q: string): Promise<string[] | null> {
  const terms = customerSearchTerms(q);
  const companyIds: string[] = [];
  if (terms.email) {
    const [orders, invites] = await Promise.all([
      db().from("customer_orders").select("company_id").ilike("contact_email", terms.email).limit(200),
      db().from("company_invites").select("company_id").eq("email", terms.email).limit(200),
    ]);
    fail(orders.error);
    fail(invites.error);
    companyIds.push(...((orders.data ?? []) as { company_id: string }[]).map((r) => r.company_id));
    companyIds.push(...((invites.data ?? []) as { company_id: string }[]).map((r) => r.company_id));
    return uniq(companyIds);
  }
  if (terms.name.length >= 2) {
    const profiles = await db()
      .from("customer_profiles")
      .select("id")
      .ilike("full_name", `%${escapeIlike(terms.name)}%`)
      .limit(200);
    fail(profiles.error);
    const userIds = ((profiles.data ?? []) as { id: string }[]).map((r) => r.id);
    if (userIds.length > 0) {
      const members = await db()
        .from("company_members")
        .select("company_id")
        .in("user_id", userIds)
        .eq("status", "active")
        .limit(500);
      fail(members.error);
      companyIds.push(...((members.data ?? []) as { company_id: string }[]).map((r) => r.company_id));
    }
  }
  return companyIds.length > 0 ? uniq(companyIds) : null;
}

async function companyIdsWithOrders(mode: "open" | "any"): Promise<string[]> {
  let query = db().from("customer_orders").select("company_id").limit(5000);
  if (mode === "open") {
    query = query.not("status", "in", "(closed,cancelled,declined,expired,delivered)");
  }
  const { data, error } = await query;
  fail(error);
  return uniq(((data ?? []) as { company_id: string }[]).map((r) => r.company_id));
}

export async function listCustomers(
  query: CustomerListQuery
): Promise<{ items: AdminCustomerRow[]; total: number }> {
  const [matchIds, orderIds] = await Promise.all([
    query.q ? relatedMatchIds(query.q) : Promise.resolve(null),
    query.hasOrders ? companyIdsWithOrders(query.hasOrders === "open" ? "open" : "any") : Promise.resolve(null),
  ]);
  const base = db().from("customer_companies").select(COMPANY_COLUMNS, { count: "exact" });
  const { data, error, count } = await applyCustomerListFilters(base, query, {
    matchIds,
    restrictIds: query.hasOrders === "open" || query.hasOrders === "any" ? orderIds : null,
    excludeIds: query.hasOrders === "none" ? orderIds : null,
  });
  fail(error);
  const rows = (data ?? []) as unknown as CompanyRow[];
  const stats = await statsFor(rows.map((r) => r.id));
  return { items: rows.map((r) => toRow(r, stats.get(r.id))), total: count ?? rows.length };
}

async function readCompany(id: string): Promise<CompanyRow> {
  const { data, error } = await db().from("customer_companies").select(COMPANY_COLUMNS).eq("id", id).maybeSingle();
  fail(error);
  if (!data) throw new CustomerServiceError(404, "Customer not found");
  return data as unknown as CompanyRow;
}

async function activeMemberIds(companyId: string): Promise<string[]> {
  const { data, error } = await db()
    .from("company_members")
    .select("user_id")
    .eq("company_id", companyId)
    .eq("status", "active");
  fail(error);
  return ((data ?? []) as { user_id: string }[]).map((r) => r.user_id);
}

async function orderIdsFor(companyId: string): Promise<string[]> {
  const { data, error } = await db().from("customer_orders").select("id").eq("company_id", companyId).limit(2000);
  fail(error);
  return ((data ?? []) as { id: string }[]).map((r) => r.id);
}

export async function getCustomerDetail(id: string): Promise<AdminCustomerDetail & { taxIdFull: string | null }> {
  const company = await readCompany(id);
  const [stats, owner, invites, staffAction, orderIds] = await Promise.all([
    statsFor([id]),
    db().from("company_members").select("user_id").eq("company_id", id).eq("status", "active").eq("role", "owner").limit(1).maybeSingle(),
    db().from("company_invites").select("id", { count: "exact", head: true }).eq("company_id", id).is("accepted_at", null).gt("expires_at", new Date().toISOString()),
    db().from("customer_orders").select("id", { count: "exact", head: true }).eq("company_id", id).eq("needs_staff_action", true),
    orderIdsFor(id),
  ]);
  fail(owner.error);
  fail(invites.error);
  fail(staffAction.error);
  let ownerName: string | null = null;
  if (owner.data?.user_id) {
    const { data } = await db().from("customer_profiles").select("full_name").eq("id", owner.data.user_id).maybeSingle();
    ownerName = (data as { full_name: string | null } | null)?.full_name ?? null;
  }
  let unread = 0;
  if (orderIds.length > 0) {
    const res = await db()
      .from("customer_order_messages")
      .select("id", { count: "exact", head: true })
      .in("order_id", orderIds)
      .eq("author_type", "customer")
      .is("read_by_staff_at", null);
    fail(res.error);
    unread = res.count ?? 0;
  }
  const s = stats.get(id);
  const needsAction: AdminCustomerDetail["needsAction"] = [];
  if (company.status === "blocked") needsAction.push({ kind: "blocked" });
  if (!company.completed_at) needsAction.push({ kind: "incomplete" });
  if ((staffAction.count ?? 0) > 0) needsAction.push({ kind: "staffAction", count: staffAction.count ?? 0 });
  if (unread > 0) needsAction.push({ kind: "unreadMessages", count: unread });

  return {
    ...toRow(company, s),
    taxIdFull: company.tax_id,
    website: company.website,
    phoneE164: company.phone_e164,
    defaultCurrency: company.default_currency,
    registration: company.registration ?? {},
    completedAt: company.completed_at,
    updatedAt: company.updated_at,
    ownerName,
    lastOrderAt: s?.lastOrderAt ?? null,
    needsAction,
    pendingInviteCount: invites.count ?? 0,
  };
}

type Actor = Pick<CmsUser, "id" | "name">;

/** Writes both audit trails: the customer-facing log (actor label only) and the CMS log. */
export async function logCustomerAudit(
  actor: Actor,
  companyId: string,
  action: string,
  input: { targetType?: string; targetId?: string; meta?: Record<string, unknown>; details?: string; entityLabel?: string } = {}
): Promise<void> {
  const client = db();
  const { error } = await client.from("customer_audit_log").insert({
    actor_type: "staff",
    actor_id: actor.id,
    actor_label: actor.name,
    company_id: companyId,
    action,
    target_type: input.targetType ?? "company",
    target_id: input.targetId ?? companyId,
    meta: input.meta ?? {},
  });
  if (error) console.error("customer_audit_log insert failed:", error.message);
  try {
    await addAuditLogDurable({
      userId: actor.id,
      userName: actor.name,
      action,
      module: "customers",
      resourceId: companyId,
      entityType: input.targetType ?? "company",
      entityLabel: input.entityLabel,
      details: input.details,
    });
  } catch (err) {
    console.error("cms_audit_logs insert failed:", err);
  }
}

async function recomputeCompleteness(companyId: string): Promise<void> {
  const company = await readCompany(companyId);
  const [{ data: owner }, addresses] = await Promise.all([
    db().from("company_members").select("user_id").eq("company_id", companyId).eq("status", "active").eq("role", "owner").limit(1).maybeSingle(),
    listAddresses(companyId),
  ]);
  let profile: { countryCode: string; fullName: string | null; phoneE164: string | null } | null = null;
  if (owner?.user_id) {
    const { data } = await db().from("customer_profiles").select("country_code, full_name, phone_e164").eq("id", owner.user_id).maybeSingle();
    const p = data as { country_code: string; full_name: string | null; phone_e164: string | null } | null;
    if (p) profile = { countryCode: p.country_code, fullName: p.full_name, phoneE164: p.phone_e164 };
  }
  const result = profileCompleteness(
    profile,
    {
      id: company.id,
      accountType: company.account_type,
      legalName: company.legal_name,
      tradeName: company.trade_name,
      countryCode: company.country_code,
      taxId: company.tax_id,
      taxIdType: company.tax_id_type,
      taxIdLabel: company.tax_id_label,
      registration: company.registration ?? {},
      website: company.website,
      phoneE164: company.phone_e164,
      defaultCurrency: company.default_currency,
      status: company.status,
      completedAt: company.completed_at,
    },
    addresses
  );
  const completedAt = result.complete ? (company.completed_at ?? new Date().toISOString()) : null;
  if (completedAt !== company.completed_at) {
    const { error } = await db().from("customer_companies").update({ completed_at: completedAt }).eq("id", companyId);
    fail(error);
  }
}

export async function updateCompany(id: string, patch: CompanyPatch, actor: Actor): Promise<void> {
  const company = await readCompany(id);
  const update: Record<string, unknown> = {};
  if (patch.legalName !== undefined) update.legal_name = patch.legalName;
  if (patch.tradeName !== undefined) update.trade_name = patch.tradeName;
  if (patch.website !== undefined) update.website = patch.website;
  if (patch.phoneE164 !== undefined) update.phone_e164 = patch.phoneE164;
  if (patch.defaultCurrency !== undefined) update.default_currency = patch.defaultCurrency;
  if (patch.crmAccountId !== undefined) update.crm_account_id = patch.crmAccountId;
  if (patch.taxId !== undefined) {
    if (patch.taxId === null) {
      update.tax_id = null;
      update.tax_id_type = null;
      update.tax_id_label = null;
    } else {
      const rule = getCountryRule(company.country_code);
      const doc = documentsFor(rule, company.account_type).find((d) => d.id === patch.documentId);
      update.tax_id = patch.taxId;
      update.tax_id_type = doc?.taxIdType ?? "other";
      update.tax_id_label = doc?.id ?? null;
    }
  }
  if (patch.registration !== undefined) update.registration = patch.registration;

  const { error } = await db().from("customer_companies").update(update).eq("id", id);
  if (error?.code === "23505") throw new CustomerServiceError(409, "A customer with this tax id already exists");
  fail(error);
  await recomputeCompleteness(id);
  await logCustomerAudit(actor, id, "customers.company.update", {
    meta: { fields: Object.keys(update) },
    details: `Updated ${Object.keys(update).join(", ")}`,
    entityLabel: company.legal_name,
  });
}

export async function setCompanyStatus(id: string, action: "block" | "unblock", actor: Actor): Promise<void> {
  const company = await readCompany(id);
  const status = action === "block" ? "blocked" : "active";
  if (company.status === status) return;
  const { error } = await db().from("customer_companies").update({ status }).eq("id", id);
  fail(error);
  await logCustomerAudit(actor, id, `customers.company.${action}`, { entityLabel: company.legal_name });
}

export async function revealTaxId(id: string, actor: Actor): Promise<string | null> {
  const company = await readCompany(id);
  await logCustomerAudit(actor, id, "customers.tax_id.reveal", {
    entityLabel: company.legal_name,
    meta: { taxIdType: company.tax_id_type },
  });
  return company.tax_id;
}

// ----- Members & invites -----

type MemberRow = { user_id: string; role: CompanyMemberRole; status: "active" | "removed"; created_at: string };
type ProfileRow = {
  id: string; full_name: string | null; job_title: string | null; phone_e164: string | null; locale: string;
  status: "active" | "disabled" | "deleted"; first_login_at: string | null;
};

export async function listMembers(companyId: string): Promise<{ members: AdminCustomerMember[]; invites: AdminCustomerInvite[] }> {
  await readCompany(companyId);
  const [members, invites] = await Promise.all([
    db().from("company_members").select("user_id, role, status, created_at").eq("company_id", companyId).order("created_at"),
    db().from("company_invites").select("id, email, role, expires_at, created_at").eq("company_id", companyId).is("accepted_at", null).order("created_at", { ascending: false }).limit(50),
  ]);
  fail(members.error);
  fail(invites.error);
  const rows = (members.data ?? []) as MemberRow[];
  const ids = rows.map((r) => r.user_id);
  const profiles = new Map<string, ProfileRow>();
  const emails = new Map<string, string>();
  if (ids.length > 0) {
    const { data, error } = await db()
      .from("customer_profiles")
      .select("id, full_name, job_title, phone_e164, locale, status, first_login_at")
      .in("id", ids);
    fail(error);
    for (const p of (data ?? []) as ProfileRow[]) profiles.set(p.id, p);
    // E-mails live in auth.users: one RPC (service_role only); falls back to per-user lookups if the migration is missing.
    const { data: mailRows, error: mailError } = await db().rpc("company_member_emails", { p_company_id: companyId });
    if (!mailError && Array.isArray(mailRows)) {
      for (const m of mailRows as Array<{ user_id: string; email: string | null }>) {
        if (m.email) emails.set(m.user_id, m.email);
      }
    } else {
      await Promise.all(
        ids.slice(0, 50).map(async (uid) => {
          const { data: u } = await db().auth.admin.getUserById(uid);
          if (u?.user?.email) emails.set(uid, u.user.email);
        })
      );
    }
  }
  const now = Date.now();
  return {
    members: rows.map((r) => {
      const p = profiles.get(r.user_id);
      return {
        userId: r.user_id,
        role: r.role,
        status: r.status,
        fullName: p?.full_name ?? null,
        emailMasked: maskEmail(emails.get(r.user_id)),
        jobTitle: p?.job_title ?? null,
        phoneE164: p?.phone_e164 ?? null,
        locale: p?.locale ?? "en",
        profileStatus: p?.status ?? "deleted",
        firstLoginAt: p?.first_login_at ?? null,
        joinedAt: r.created_at,
      };
    }),
    invites: ((invites.data ?? []) as { id: string; email: string; role: CompanyMemberRole; expires_at: string; created_at: string }[]).map((i) => ({
      id: i.id,
      emailMasked: maskEmail(i.email),
      role: i.role,
      expiresAt: i.expires_at,
      createdAt: i.created_at,
      expired: new Date(i.expires_at).getTime() < now,
    })),
  };
}

export async function patchMember(companyId: string, patch: MemberPatch, actor: Actor): Promise<void> {
  const company = await readCompany(companyId);
  const update = "remove" in patch ? { status: "removed" } : { role: patch.role };
  const { data, error } = await db()
    .from("company_members")
    .update(update)
    .eq("company_id", companyId)
    .eq("user_id", patch.userId)
    .select("user_id")
    .maybeSingle();
  if (error?.message?.includes("last_owner")) {
    throw new CustomerServiceError(409, "The last owner cannot be removed or demoted");
  }
  fail(error);
  if (!data) throw new CustomerServiceError(404, "Member not found");
  await logCustomerAudit(actor, companyId, "remove" in patch ? "customers.member.remove" : "customers.member.role", {
    targetType: "member",
    targetId: patch.userId,
    meta: "remove" in patch ? {} : { role: patch.role },
    entityLabel: company.legal_name,
  });
}

export async function revokeInvite(companyId: string, inviteId: string, actor: Actor): Promise<void> {
  const company = await readCompany(companyId);
  const { data, error } = await db()
    .from("company_invites")
    .delete()
    .eq("company_id", companyId)
    .eq("id", inviteId)
    .is("accepted_at", null)
    .select("id")
    .maybeSingle();
  fail(error);
  if (!data) throw new CustomerServiceError(404, "Invite not found");
  await logCustomerAudit(actor, companyId, "customers.invite.revoke", {
    targetType: "invite",
    targetId: inviteId,
    entityLabel: company.legal_name,
  });
}

type InviteTarget = { id: string; email: string; role: CompanyMemberRole };

async function queueInviteEmail(inviteId: string, email: string, token: string): Promise<boolean> {
  const mail = await enqueueEmail({
    to: email, template: "invite", locale: "en", params: { path: `/account/invite/${token}` },
    dedupeKey: `invite:${inviteId}:${hashInviteToken(token).slice(0, 12)}`,
  });
  return mail.ok;
}

/** Staff-side invite (service role mirror of customer_invite_member): company accounts only, staff e-mails refused. */
export async function createInvite(
  companyId: string, input: { email: string; role: CompanyMemberRole }, actor: Actor
): Promise<{ id: string; emailQueued: boolean }> {
  const company = await readCompany(companyId);
  if (company.account_type !== "company" || company.status !== "active") {
    throw new CustomerServiceError(409, "Team invites are only available for active company accounts");
  }
  const email = input.email.trim().toLowerCase();
  const { data: identity, error: idErr } = await db().rpc("account_identity_for_email", { p_email: email });
  fail(idErr);
  if (identity === "staff") throw new CustomerServiceError(409, "This e-mail belongs to a staff account");
  const token = newInviteToken();
  fail((await db().from("company_invites").delete().eq("company_id", companyId).eq("email", email).is("accepted_at", null)).error);
  const { data, error } = await db()
    .from("company_invites")
    .insert({ company_id: companyId, email, role: input.role, token_hash: hashInviteToken(token) })
    .select("id")
    .single();
  fail(error);
  const id = (data as { id: string }).id;
  const emailQueued = await queueInviteEmail(id, email, token);
  await logCustomerAudit(actor, companyId, "customers.invite.create", {
    targetType: "invite", targetId: id, meta: { role: input.role }, entityLabel: company.legal_name,
  });
  return { id, emailQueued };
}

/** New token + fresh 7-day expiry on the same pending invite, and a new e-mail. */
export async function resendInvite(companyId: string, inviteId: string, actor: Actor): Promise<{ emailQueued: boolean }> {
  const company = await readCompany(companyId);
  const { data: found, error: findErr } = await db()
    .from("company_invites").select("id, email, role").eq("company_id", companyId).eq("id", inviteId).is("accepted_at", null).maybeSingle();
  fail(findErr);
  if (!found) throw new CustomerServiceError(404, "Invite not found");
  const invite = found as InviteTarget;
  const token = newInviteToken();
  fail((await db().from("company_invites").update({
    token_hash: hashInviteToken(token), expires_at: new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString(),
  }).eq("id", inviteId)).error);
  const emailQueued = await queueInviteEmail(invite.id, invite.email, token);
  await logCustomerAudit(actor, companyId, "customers.invite.resend", {
    targetType: "invite", targetId: inviteId, meta: { role: invite.role }, entityLabel: company.legal_name,
  });
  return { emailQueued };
}

// ----- Addresses -----

type AddressRow = {
  id: string; company_id: string; label: string | null; kind: CustomerAddress["kind"]; recipient_name: string | null;
  line1: string; line2: string | null; district: string | null; city: string; state_code: string | null;
  postal_code: string | null; country_code: string; phone_e164: string | null;
  is_default_billing: boolean; is_default_shipping: boolean;
};

const ADDRESS_COLUMNS =
  "id, company_id, label, kind, recipient_name, line1, line2, district, city, state_code, postal_code, country_code, phone_e164, is_default_billing, is_default_shipping";

const toAddress = (r: AddressRow): CustomerAddress => ({
  id: r.id,
  companyId: r.company_id,
  label: r.label,
  kind: r.kind,
  recipientName: r.recipient_name,
  line1: r.line1,
  line2: r.line2,
  district: r.district,
  city: r.city,
  stateCode: r.state_code,
  postalCode: r.postal_code,
  countryCode: r.country_code,
  phoneE164: r.phone_e164,
  isDefaultBilling: r.is_default_billing,
  isDefaultShipping: r.is_default_shipping,
});

export async function listAddresses(companyId: string): Promise<CustomerAddress[]> {
  const { data, error } = await db().from("customer_addresses").select(ADDRESS_COLUMNS).eq("company_id", companyId).order("created_at");
  fail(error);
  return ((data ?? []) as AddressRow[]).map(toAddress);
}

const addressToRow = (companyId: string, a: AdminAddressInput) => ({
  company_id: companyId,
  label: a.label,
  kind: a.kind,
  recipient_name: a.recipientName,
  line1: a.line1,
  line2: a.line2,
  district: a.district,
  city: a.city,
  state_code: a.stateCode,
  postal_code: a.postalCode,
  country_code: a.countryCode,
  phone_e164: a.phoneE164,
  is_default_billing: a.isDefaultBilling,
  is_default_shipping: a.isDefaultShipping,
});

export async function saveAddress(
  companyId: string,
  input: AdminAddressInput,
  actor: Actor,
  addressId?: string
): Promise<CustomerAddress> {
  const company = await readCompany(companyId);
  const row = addressToRow(companyId, input);
  const query = addressId
    ? db().from("customer_addresses").update(row).eq("id", addressId).eq("company_id", companyId)
    : db().from("customer_addresses").insert(row);
  const { data, error } = await query.select(ADDRESS_COLUMNS).maybeSingle();
  fail(error);
  if (!data) throw new CustomerServiceError(404, "Address not found");
  await recomputeCompleteness(companyId);
  await logCustomerAudit(actor, companyId, addressId ? "customers.address.update" : "customers.address.create", {
    targetType: "address",
    targetId: (data as AddressRow).id,
    meta: { kind: input.kind, countryCode: input.countryCode },
    entityLabel: company.legal_name,
  });
  return toAddress(data as AddressRow);
}

export async function deleteAddress(companyId: string, addressId: string, actor: Actor): Promise<void> {
  const company = await readCompany(companyId);
  const { data, error } = await db().from("customer_addresses").delete().eq("id", addressId).eq("company_id", companyId).select("id").maybeSingle();
  fail(error);
  if (!data) throw new CustomerServiceError(404, "Address not found");
  await recomputeCompleteness(companyId);
  await logCustomerAudit(actor, companyId, "customers.address.delete", {
    targetType: "address",
    targetId: addressId,
    entityLabel: company.legal_name,
  });
}

// ----- Orders, quotes, history -----

type OrderRow = {
  id: string; reference: string; kind: "rfq" | "purchase"; status: OrderStatus; currency: string | null;
  assignee_name: string | null; needs_staff_action: boolean; current_quote_version: number;
  quote_valid_until: string | null; submission_id: string | null; created_at: string; updated_at: string;
};
type VersionRow = {
  id: string; order_id: string; version: number; status: AdminQuoteVersion["status"]; currency: string | null;
  total: number | null; valid_until: string | null; published_by_label: string | null; published_at: string | null;
};

export async function listOrders(companyId: string): Promise<{ orders: AdminCustomerOrder[]; versions: AdminQuoteVersion[] }> {
  await readCompany(companyId);
  const { data, error } = await db()
    .from("customer_orders")
    .select("id, reference, kind, status, currency, assignee_name, needs_staff_action, current_quote_version, quote_valid_until, submission_id, created_at, updated_at")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false })
    .limit(500);
  fail(error);
  const orders = (data ?? []) as OrderRow[];
  const ids = orders.map((o) => o.id);
  const itemCounts = new Map<string, number>();
  let versions: VersionRow[] = [];
  if (ids.length > 0) {
    const [items, vers] = await Promise.all([
      db().from("customer_order_items").select("order_id").in("order_id", ids).limit(5000),
      db()
        .from("customer_quote_versions")
        .select("id, order_id, version, status, currency, total, valid_until, published_by_label, published_at")
        .in("order_id", ids)
        .neq("status", "draft")
        .order("published_at", { ascending: false })
        .limit(500),
    ]);
    fail(items.error);
    fail(vers.error);
    for (const i of (items.data ?? []) as { order_id: string }[]) itemCounts.set(i.order_id, (itemCounts.get(i.order_id) ?? 0) + 1);
    versions = (vers.data ?? []) as VersionRow[];
  }
  const currentTotal = new Map<string, number | null>();
  for (const v of versions) {
    const order = orders.find((o) => o.id === v.order_id);
    if (order && order.current_quote_version === v.version) currentTotal.set(v.order_id, v.total);
  }
  const refs = new Map(orders.map((o) => [o.id, o.reference]));
  return {
    orders: orders.map((o) => ({
      id: o.id,
      reference: o.reference,
      kind: o.kind,
      status: o.status,
      currency: o.currency,
      total: currentTotal.get(o.id) ?? null,
      assigneeName: o.assignee_name,
      needsStaffAction: o.needs_staff_action,
      currentQuoteVersion: o.current_quote_version,
      quoteValidUntil: o.quote_valid_until,
      submissionId: o.submission_id,
      itemCount: itemCounts.get(o.id) ?? 0,
      createdAt: o.created_at,
      updatedAt: o.updated_at,
    })),
    versions: versions.map((v) => ({
      id: v.id,
      orderId: v.order_id,
      orderReference: refs.get(v.order_id) ?? "",
      version: v.version,
      status: v.status,
      currency: v.currency,
      total: v.total,
      validUntil: v.valid_until,
      publishedByLabel: v.published_by_label,
      publishedAt: v.published_at,
    })),
  };
}

/** Legacy quote submissions linked to the company's members; projection only (no meta, no notes — S7). */
export async function listLegacySubmissions(companyId: string): Promise<AdminLegacySubmission[]> {
  await readCompany(companyId);
  const userIds = await activeMemberIds(companyId);
  if (userIds.length === 0) return [];
  const links = await db().from("customer_submission_links").select("submission_id").in("user_id", userIds).limit(500);
  fail(links.error);
  const ids = uniq(((links.data ?? []) as { submission_id: string }[]).map((l) => l.submission_id));
  if (ids.length === 0) return [];
  const { data, error } = await db()
    .from("cms_form_submissions")
    .select("id, status, data, created_at")
    .in("id", ids)
    .neq("status", "spam")
    .order("created_at", { ascending: false });
  fail(error);
  return ((data ?? []) as { id: string; status: string; data: Record<string, unknown> | null; created_at: string }[]).map((s) => {
    const d = s.data ?? {};
    const items = Array.isArray(d.items) ? d.items.length : Number(d.itemCount ?? 0) || 0;
    return {
      id: s.id,
      status: s.status,
      referenceId: typeof d.referenceId === "string" ? d.referenceId : null,
      total: typeof d.total === "number" ? d.total : null,
      currency: typeof d.currency === "string" ? d.currency : null,
      itemCount: items,
      createdAt: s.created_at,
    };
  });
}

// ----- Messages -----

type MessageRow = {
  id: string; order_id: string; author_type: "customer" | "staff"; author_label: string | null; body: string;
  read_by_staff_at: string | null; read_by_customer_at: string | null; created_at: string;
};

export async function listMessages(companyId: string): Promise<AdminCustomerMessage[]> {
  await readCompany(companyId);
  const { data: orders, error: oErr } = await db().from("customer_orders").select("id, reference").eq("company_id", companyId).limit(2000);
  fail(oErr);
  const refs = new Map(((orders ?? []) as { id: string; reference: string }[]).map((o) => [o.id, o.reference]));
  if (refs.size === 0) return [];
  const { data, error } = await db()
    .from("customer_order_messages")
    .select("id, order_id, author_type, author_label, body, read_by_staff_at, read_by_customer_at, created_at")
    .in("order_id", [...refs.keys()])
    .order("created_at", { ascending: false })
    .limit(300);
  fail(error);
  return ((data ?? []) as MessageRow[]).map((m) => ({
    id: m.id,
    orderId: m.order_id,
    orderReference: refs.get(m.order_id) ?? "",
    authorType: m.author_type,
    authorLabel: m.author_label,
    body: m.body,
    readByStaffAt: m.read_by_staff_at,
    readByCustomerAt: m.read_by_customer_at,
    createdAt: m.created_at,
  }));
}

/** Staff reply signed with the staff display name (never the e-mail); marks the thread as read by staff. */
export async function replyMessage(companyId: string, orderId: string, body: string, actor: Actor): Promise<AdminCustomerMessage> {
  const company = await readCompany(companyId);
  const { data: order, error: oErr } = await db()
    .from("customer_orders")
    .select("id, reference, status")
    .eq("id", orderId)
    .eq("company_id", companyId)
    .maybeSingle();
  fail(oErr);
  if (!order) throw new CustomerServiceError(404, "Order not found");
  if ((order as { status: OrderStatus }).status === "closed") throw new CustomerServiceError(409, "Order is closed");
  const now = new Date().toISOString();
  const { data, error } = await db()
    .from("customer_order_messages")
    .insert({ order_id: orderId, author_type: "staff", author_id: actor.id, author_label: actor.name, body, read_by_staff_at: now })
    .select("id, order_id, author_type, author_label, body, read_by_staff_at, read_by_customer_at, created_at")
    .single();
  fail(error);
  await db().from("customer_order_messages").update({ read_by_staff_at: now }).eq("order_id", orderId).eq("author_type", "customer").is("read_by_staff_at", null);
  await logCustomerAudit(actor, companyId, "customers.message.reply", {
    targetType: "order",
    targetId: orderId,
    meta: { length: body.length },
    entityLabel: company.legal_name,
  });
  const m = data as MessageRow;
  await notifyStaffMessage(
    { id: orderId, reference: (order as { reference: string }).reference, companyId },
    { id: m.id, salesName: actor.name }
  );
  return {
    id: m.id,
    orderId: m.order_id,
    orderReference: (order as { reference: string }).reference,
    authorType: m.author_type,
    authorLabel: m.author_label,
    body: m.body,
    readByStaffAt: m.read_by_staff_at,
    readByCustomerAt: m.read_by_customer_at,
    createdAt: m.created_at,
  };
}

export async function markMessagesRead(companyId: string, orderId: string): Promise<void> {
  const { data: order } = await db().from("customer_orders").select("id").eq("id", orderId).eq("company_id", companyId).maybeSingle();
  if (!order) throw new CustomerServiceError(404, "Order not found");
  const { error } = await db()
    .from("customer_order_messages")
    .update({ read_by_staff_at: new Date().toISOString() })
    .eq("order_id", orderId)
    .eq("author_type", "customer")
    .is("read_by_staff_at", null);
  fail(error);
}

// ----- Activity -----

export async function listActivity(companyId: string): Promise<AdminActivityItem[]> {
  await readCompany(companyId);
  const userIds = await activeMemberIds(companyId);
  const [customerLog, cmsLog, outbox] = await Promise.all([
    db().from("customer_audit_log").select("id, actor_type, actor_label, action, target_type, created_at").eq("company_id", companyId).order("created_at", { ascending: false }).limit(200),
    db().from("cms_audit_logs").select("id, user_name, action, entity_type, details, created_at").eq("module", "customers").eq("resource_id", companyId).order("created_at", { ascending: false }).limit(200),
    userIds.length > 0
      ? db().from("customer_email_outbox").select("id, template, status, sent_at, created_at").in("to_user_id", userIds).order("created_at", { ascending: false }).limit(100)
      : Promise.resolve({ data: [], error: null }),
  ]);
  fail(customerLog.error);
  fail(cmsLog.error);
  fail(outbox.error);
  const items: AdminActivityItem[] = [];
  for (const r of (customerLog.data ?? []) as { id: string; actor_type: "customer" | "staff" | "system"; actor_label: string | null; action: string; target_type: string | null; created_at: string }[]) {
    items.push({ id: `c-${r.id}`, source: r.actor_type === "staff" ? "staff" : "customer", actorLabel: r.actor_label, action: r.action, targetType: r.target_type, details: null, createdAt: r.created_at });
  }
  const seenActions = new Set(items.filter((i) => i.source === "staff").map((i) => `${i.action}|${i.createdAt.slice(0, 19)}`));
  for (const r of (cmsLog.data ?? []) as { id: string; user_name: string; action: string; entity_type: string | null; details: string | null; created_at: string }[]) {
    // Staff actions are logged in both tables; keep one line per action.
    if (seenActions.has(`${r.action}|${r.created_at.slice(0, 19)}`)) continue;
    items.push({ id: `s-${r.id}`, source: "staff", actorLabel: r.user_name, action: r.action, targetType: r.entity_type, details: r.details, createdAt: r.created_at });
  }
  for (const r of (outbox.data ?? []) as { id: string; template: string; status: string; sent_at: string | null; created_at: string }[]) {
    items.push({ id: `e-${r.id}`, source: "email", actorLabel: null, action: `email.${r.template}`, targetType: "email", details: r.status, createdAt: r.sent_at ?? r.created_at });
  }
  return items.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 300);
}

// ----- Notes -----

type NoteRow = { id: string; author_id: string | null; author_label: string | null; body: string; created_at: string; updated_at: string };
const NOTE_COLUMNS = "id, author_id, author_label, body, created_at, updated_at";
const toNote = (n: NoteRow, actorId: string): AdminCustomerNote => ({
  id: n.id,
  authorId: n.author_id,
  authorLabel: n.author_label,
  body: n.body,
  createdAt: n.created_at,
  updatedAt: n.updated_at,
  mine: n.author_id === actorId,
});

export async function listNotes(companyId: string, actorId: string): Promise<AdminCustomerNote[]> {
  await readCompany(companyId);
  const { data, error } = await db().from("cms_customer_notes").select(NOTE_COLUMNS).eq("company_id", companyId).order("created_at", { ascending: false }).limit(200);
  fail(error);
  return ((data ?? []) as NoteRow[]).map((n) => toNote(n, actorId));
}

export async function addNote(companyId: string, body: string, actor: Actor): Promise<AdminCustomerNote> {
  const company = await readCompany(companyId);
  const { data, error } = await db()
    .from("cms_customer_notes")
    .insert({ company_id: companyId, author_id: actor.id, author_label: actor.name, body })
    .select(NOTE_COLUMNS)
    .single();
  fail(error);
  await logCustomerAudit(actor, companyId, "customers.note.create", {
    targetType: "note",
    targetId: (data as NoteRow).id,
    entityLabel: company.legal_name,
  });
  return toNote(data as NoteRow, actor.id);
}

export async function deleteNote(companyId: string, noteId: string, actor: Actor, canDeleteAny: boolean): Promise<void> {
  const company = await readCompany(companyId);
  let query = db().from("cms_customer_notes").delete().eq("id", noteId).eq("company_id", companyId);
  if (!canDeleteAny) query = query.eq("author_id", actor.id);
  const { data, error } = await query.select("id").maybeSingle();
  fail(error);
  if (!data) throw new CustomerServiceError(404, "Note not found");
  await logCustomerAudit(actor, companyId, "customers.note.delete", {
    targetType: "note",
    targetId: noteId,
    entityLabel: company.legal_name,
  });
}
