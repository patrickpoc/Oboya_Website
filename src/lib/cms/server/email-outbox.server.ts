import "server-only";

import { createServiceClient } from "@/lib/supabase/admin";
import { readBudget } from "@/lib/email/policy";
import { readCmsSettings, saveCmsSettings } from "@/lib/cms/server/settings.server";
import { maskEmail, type OutboxItemAction, type OutboxListQuery, type OutboxStats } from "@/lib/cms/email-outbox/model";

const TABLE = "customer_email_outbox";
const HOUR = 3_600_000;

export async function getOutboxStats(): Promise<OutboxStats> {
  const db = createServiceClient();
  const now = Date.now();
  const day = new Date(now - 24 * HOUR).toISOString();
  const hour = new Date(now - HOUR).toISOString();
  const count = async (build: (q: ReturnType<typeof base>) => unknown) => {
    const { count: c, error } = (await build(base())) as { count: number | null; error: unknown };
    if (error) throw new Error("outbox_stats");
    return c ?? 0;
  };
  const base = () => db.from(TABLE).select("id", { count: "exact", head: true });
  const [queued, sent24h, failed24h, sentLastHour, failedLastHour, providerErrors24h, oldest, settings] = await Promise.all([
    count((q) => q.eq("status", "queued")),
    count((q) => q.eq("status", "sent").gte("sent_at", day)),
    count((q) => q.eq("status", "failed").gte("updated_at", day)),
    count((q) => q.eq("status", "sent").gte("sent_at", hour)),
    count((q) => q.eq("status", "failed").gte("updated_at", hour)),
    count((q) => q.in("last_error", ["smtp_auth", "smtp_suspended"]).gte("updated_at", day).neq("status", "sent")),
    db.from(TABLE).select("created_at").eq("status", "queued").order("created_at").limit(1),
    readCmsSettings({ fresh: true }),
  ]);
  return {
    queued, sent24h, failed24h, sentLastHour, failedLastHour, providerErrors24h,
    oldestQueuedAt: (oldest.data?.[0] as { created_at?: string } | undefined)?.created_at ?? null,
    hourlyBudget: readBudget().hourly,
    paused: settings.email.paused,
  };
}

export async function listOutbox(query: OutboxListQuery) {
  const db = createServiceClient();
  let q = db.from(TABLE)
    .select("id,to_email,template,locale,priority,status,attempts,next_attempt_at,last_error,provider,sent_at,created_at", { count: "exact" })
    .order("created_at", { ascending: false });
  if (query.status) q = q.eq("status", query.status);
  if (query.template) q = q.eq("template", query.template);
  if (query.from) q = q.gte("created_at", `${query.from}T00:00:00Z`);
  if (query.to) q = q.lte("created_at", `${query.to}T23:59:59.999Z`);
  const start = (query.page - 1) * query.limit;
  const { data, count, error } = await q.range(start, start + query.limit - 1);
  if (error) throw new Error("outbox_list");
  const items = (data ?? []).map(({ to_email, ...row }: { to_email: string } & Record<string, unknown>) => ({
    ...row, recipient: maskEmail(to_email),
  }));
  return { items, total: count ?? 0 };
}

/** retry: failed/cancelled -> queued (attempts reset). cancel: queued -> cancelled. Null = not in a valid state. */
export async function applyOutboxAction(id: string, action: OutboxItemAction): Promise<boolean> {
  const db = createServiceClient();
  const { data, error } = action === "retry"
    ? await db.from(TABLE).update({ status: "queued", attempts: 0, next_attempt_at: new Date().toISOString(), last_error: null })
        .eq("id", id).in("status", ["failed", "cancelled"]).select("id")
    : await db.from(TABLE).update({ status: "cancelled" }).eq("id", id).eq("status", "queued").select("id");
  if (error) throw new Error("outbox_update");
  return (data?.length ?? 0) > 0;
}

export async function setEmailPaused(paused: boolean): Promise<void> {
  const current = await readCmsSettings({ fresh: true });
  await saveCmsSettings({ ...current, email: { paused } });
}
