import "server-only";

import type { User } from "@supabase/supabase-js";
import { mapMessage } from "@/lib/account/orders.server";
import type { CustomerProfile, OrderMessage } from "@/lib/account/types";
import { notifyStaffCustomerMessage } from "@/lib/email/staff-notify.server";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const MESSAGES_PER_HOUR = 20;

type Failure = { ok: false; status: 403 | 404 | 409 | 429 | 503; error: string };

/**
 * Customers have no INSERT grant on customer_order_messages. This validates (order visible under RLS, not closed,
 * role >= buyer), applies a DB-backed hourly cap (shared by all instances) and inserts with the service role.
 */
export async function postCustomerMessage(input: {
  idOrReference: string; body: string; user: User; profile: CustomerProfile;
}): Promise<{ ok: true; message: OrderMessage } | Failure> {
  if (!isServiceRoleConfigured()) return { ok: false, status: 503, error: "unavailable" };
  const db = await createClient();
  const isId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.idOrReference);
  const base = db.from("customer_orders").select("id,reference,status,company_id");
  const { data: order } = await (isId ? base.eq("id", input.idOrReference) : base.eq("reference", input.idOrReference)).maybeSingle();
  if (!order) return { ok: false, status: 404, error: "notFound" };
  if (order.status === "closed") return { ok: false, status: 409, error: "orderClosed" };
  const { data: member } = await db.from("company_members").select("role")
    .eq("company_id", order.company_id).eq("user_id", input.user.id).eq("status", "active").maybeSingle();
  if (!member || !["owner", "admin", "buyer"].includes(member.role as string)) return { ok: false, status: 403, error: "forbidden" };

  const admin = createServiceClient();
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const { count, error: countError } = await admin.from("customer_order_messages")
    .select("id", { count: "exact", head: true }).eq("author_id", input.user.id).gte("created_at", since);
  if (countError) return { ok: false, status: 503, error: "unavailable" };
  if ((count ?? 0) >= MESSAGES_PER_HOUR) return { ok: false, status: 429, error: "rateLimited" };

  const { data, error } = await admin.from("customer_order_messages").insert({
    order_id: order.id, author_type: "customer", author_id: input.user.id,
    author_label: input.profile.fullName?.trim() || "Customer", body: input.body,
    read_by_customer_at: new Date().toISOString(),
  }).select("id,author_type,author_label,body,read_by_customer_at,created_at").single();
  if (error || !data) return { ok: false, status: 503, error: "unavailable" };
  const message = mapMessage(data as Record<string, unknown>);
  await notifyStaffCustomerMessage({ id: order.id as string, reference: order.reference as string });
  return { ok: true, message };
}
