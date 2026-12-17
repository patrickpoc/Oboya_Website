import "server-only";

import { enqueueEmail } from "@/lib/email/enqueue.server";
import type { EmailTemplate } from "@/lib/email/types";
import { createServiceClient } from "@/lib/supabase/admin";
import type { AttemptStatus } from "./types";

/**
 * Customer e-mail per attempt status. A card rejection is silent (the buyer can retry inside the live preference);
 * the failure mail goes out only when the attempt expires or the gateway cancels it.
 */
export function paymentEmailTemplate(status: AttemptStatus): EmailTemplate | null {
  if (status === "pending") return "paymentPending";
  if (status === "approved") return "paymentReceived";
  if (status === "expired" || status === "cancelled") return "paymentFailed";
  return null;
}

export const ORDER_COLUMNS = "reference, contact_email, created_by";

/** Never throws; the dedupe key makes webhook retries and cron re-fetches send at most one e-mail per attempt+template. */
export async function notifyPaymentStatus(input: { attemptId: string; orderId: string; status: AttemptStatus; reference?: string }) {
  const template = paymentEmailTemplate(input.status);
  if (!template) return;
  try {
    const db = createServiceClient();
    const { data: order, error } = await db.from("customer_orders").select(ORDER_COLUMNS).eq("id", input.orderId).maybeSingle();
    if (error) throw new Error(`order lookup: ${error.message}`);
    const row = order as { reference: string; contact_email: string | null; created_by: string | null } | null;
    if (!row?.contact_email) {
      console.warn("payment email skipped: order has no contact e-mail", { attemptId: input.attemptId, template });
      return;
    }
    let locale: string | undefined;
    if (row.created_by) {
      const { data: profile } = await db.from("customer_profiles").select("locale").eq("id", row.created_by).maybeSingle();
      locale = (profile as { locale?: string } | null)?.locale;
    }
    await enqueueEmail({
      to: row.contact_email,
      template,
      params: { reference: input.reference ?? row.reference, path: `/account/orders/${input.orderId}` },
      locale,
      toUserId: row.created_by,
      dedupeKey: `${template}:${input.attemptId}`,
    });
  } catch (error) {
    console.error("payment email failed:", { attemptId: input.attemptId, template, error: error instanceof Error ? error.message : "unknown" });
  }
}
