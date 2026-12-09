import "server-only";
import { readCmsSettings, readDpoEmail } from "@/lib/cms/server/settings.server";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";
import { emailFrom, getEmailProvider } from "./providers/index.server";
import { loadEmailMessages } from "./templates/messages.server";
import { processOutbox, type OutboxStore, type WorkerResult } from "./worker";
import type { OutboxRow } from "./types";

const TABLE = "customer_email_outbox";

export function createSupabaseOutboxStore(): OutboxStore {
  const db = createServiceClient();
  return {
    async sentSince(since) {
      const { count, error } = await db.from(TABLE).select("id", { count: "exact", head: true })
        .eq("status", "sent").gte("sent_at", since.toISOString());
      if (error) throw new Error("outbox_count");
      return count ?? 0;
    },
    async claim(limit) {
      const { data, error } = await db.rpc("email_outbox_claim_batch", { p_limit: limit });
      if (error) throw new Error("outbox_claim");
      return (data ?? []) as OutboxRow[];
    },
    async markSent(ids, info) {
      await db.from(TABLE).update({
        status: "sent", sent_at: new Date().toISOString(), provider: info.provider,
        provider_message_id: info.messageId?.slice(0, 200) ?? null, last_error: null,
      }).in("id", ids);
      // Invite links carry a bearer token in params.path: do not keep it once delivered.
      const { data: invites } = await db.from(TABLE).select("id,params").in("id", ids).eq("template", "invite");
      for (const row of (invites ?? []) as { id: string; params: Record<string, unknown> | null }[]) {
        await db.from(TABLE).update({ params: { ...(row.params ?? {}), path: "" } }).eq("id", row.id);
      }
    },
    async markFailed(ids, info) {
      await db.from(TABLE).update({
        status: info.status, last_error: info.error,
        ...(info.nextAt ? { next_attempt_at: info.nextAt.toISOString() } : {}),
      }).in("id", ids);
    },
  };
}

/** Setting `email.paused` (admin e-mail outbox page). Unreadable = not paused. */
async function isEmailPaused(): Promise<boolean> {
  try {
    return (await readCmsSettings({ fresh: true })).email.paused;
  } catch {
    return false;
  }
}

export async function runEmailOutbox(): Promise<WorkerResult> {
  if (!isServiceRoleConfigured()) throw new Error("Service role unavailable");
  return processOutbox({
    store: createSupabaseOutboxStore(),
    provider: getEmailProvider(),
    isPaused: isEmailPaused,
    loadMessages: loadEmailMessages,
    dpoEmail: readDpoEmail,
    from: emailFrom(),
    replyTo: process.env.EMAIL_REPLY_TO || undefined,
  });
}
