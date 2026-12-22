import { NextResponse } from "next/server";
import { cronUnauthorized } from "@/lib/security/cron-auth";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

import { enqueueEmail } from "@/lib/email/enqueue.server";
import { orderUpdateRecipients } from "@/lib/email/recipients.server";
import { readMarketplaceShopConfig } from "@/lib/cms/server/marketplace-config.server";

type Reminder = { order_id: string; reference: string; company_id: string; valid_until: string };

export async function GET(request: Request) {
  const denied = cronUnauthorized(request);
  if (denied) return denied;
  try {
    if (!isServiceRoleConfigured()) throw new Error("Service role unavailable");
    const days = (await readMarketplaceShopConfig()).rfq?.quoteReminderDays ?? 3;
    const { data, error } = await createServiceClient().rpc("customer_expire_quotes", { p_reminder_days: days });
    if (error) throw new Error("rpc failed");
    const { expired = [], reminders = [] } = (data ?? {}) as { expired?: unknown[]; reminders?: Reminder[] };
    // Only enqueue: the outbox worker drains within the hourly budget.
    let queued = 0;
    for (const r of reminders) {
      for (const to of await orderUpdateRecipients(r.company_id)) {
        const res = await enqueueEmail({
          to: to.email, toUserId: to.userId, locale: to.locale, template: "expiring",
          params: { reference: r.reference, validUntil: r.valid_until.slice(0, 10), path: `/account/orders/${r.order_id}` },
          dedupeKey: `expiring:${r.order_id}:${to.userId}`,
        });
        if (res.ok && res.queued) queued++;
      }
    }
    console.info("[customer-quotes-expiry]", { expired: expired.length, reminders: reminders.length, queued });
    return NextResponse.json({ ok: true, expired: expired.length, reminders: reminders.length, queued });
  } catch (error) {
    console.error("Quote expiry failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Expiry failed" }, { status: 500 });
  }
}
