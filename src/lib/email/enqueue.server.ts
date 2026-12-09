import "server-only";
import { isValidEmail } from "@/lib/security/email";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";
import { TEMPLATE_PRIORITY } from "./policy";
import { normalizeEmailLocale } from "./templates/render";
import { EMAIL_TEMPLATES, type EnqueueEmailInput, type EnqueueResult } from "./types";

/** Hourly caps per recipient, counted from the outbox itself so they hold across serverless instances. */
export const RECIPIENT_HOURLY_CAP = { perTemplate: 5, invite: 3, total: 12 } as const;
const STAFF_HOURLY_CAP = 200;

/** Never throws: a failed enqueue must not break the request that triggered it. */
export async function enqueueEmail(input: EnqueueEmailInput): Promise<EnqueueResult> {
  const to = input.to.trim().toLowerCase();
  if (!isValidEmail(to)) return { ok: false, error: "invalid_recipient" };
  if (!EMAIL_TEMPLATES.includes(input.template)) return { ok: false, error: "invalid_template" };
  if (!isServiceRoleConfigured()) return { ok: false, error: "unavailable" };
  try {
    const db = createServiceClient();
    const staff = process.env.CUSTOMER_NOTIFY_STAFF_EMAIL?.trim().toLowerCase();
    const since = new Date(Date.now() - 3_600_000).toISOString();
    const { data: recent, error: capError } = await db.from("customer_email_outbox")
      .select("template").eq("to_email", to).gte("created_at", since).limit(STAFF_HOURLY_CAP + 1);
    if (capError) return { ok: false, error: "db" };
    const rows = (recent ?? []) as { template: string }[];
    const isStaff = !!staff && to === staff;
    const sameTemplate = rows.filter((r) => r.template === input.template).length;
    const templateCap = isStaff ? STAFF_HOURLY_CAP : input.template === "invite" ? RECIPIENT_HOURLY_CAP.invite : RECIPIENT_HOURLY_CAP.perTemplate;
    if (sameTemplate >= templateCap || (!isStaff && rows.length >= RECIPIENT_HOURLY_CAP.total)) {
      return { ok: false, error: "rate_limited" };
    }
    const { error } = await db.from("customer_email_outbox").insert({
      to_email: to,
      to_user_id: input.toUserId ?? null,
      template: input.template,
      locale: normalizeEmailLocale(input.locale),
      params: input.params ?? {},
      priority: input.priority ?? TEMPLATE_PRIORITY[input.template],
      dedupe_key: input.dedupeKey?.slice(0, 200) ?? null,
    });
    if (error?.code === "23505") return { ok: true, queued: false, deduped: true };
    if (error) return { ok: false, error: "db" };
    return { ok: true, queued: true };
  } catch {
    return { ok: false, error: "db" };
  }
}
