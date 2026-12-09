import "server-only";
import { createServiceClient } from "@/lib/supabase/admin";

export type Recipient = { userId: string; email: string; locale: string };
export type NotifyFlag = "notify_order_updates" | "notify_messages";

/** Active members (>= buyer) of a company who opted in to `flag`. Shared by cron jobs and order notifications. */
export async function memberRecipients(companyId: string, flag: NotifyFlag = "notify_order_updates"): Promise<Recipient[]> {
  const db = createServiceClient();
  const { data: members } = await db.from("company_members").select("user_id")
    .eq("company_id", companyId).eq("status", "active").in("role", ["owner", "admin", "buyer"]);
  const ids = (members ?? []).map((m) => m.user_id as string);
  if (!ids.length) return [];
  const { data: profiles } = await db.from("customer_profiles").select("id, locale")
    .in("id", ids).eq("status", "active").eq(flag, true);
  const out: Recipient[] = [];
  for (const p of profiles ?? []) {
    const { data } = await db.auth.admin.getUserById(p.id as string);
    const email = data.user?.email;
    if (email) out.push({ userId: p.id as string, email, locale: p.locale as string });
  }
  return out;
}

export const orderUpdateRecipients = (companyId: string) => memberRecipients(companyId, "notify_order_updates");
