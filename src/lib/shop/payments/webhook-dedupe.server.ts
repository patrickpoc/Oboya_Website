import "server-only";

import { createServiceClient } from "@/lib/supabase/admin";
import type { PaymentGateway } from "./types";

export type RecordedEvent = { id: string; duplicate: boolean };

/**
 * Inserts the event keyed by (gateway, external_id). A conflict on an already processed event is a duplicate;
 * one that never finished (processed_at null) is handed back for another attempt.
 */
export async function recordWebhookEvent(input: {
  gateway: PaymentGateway;
  accountId: string | null;
  externalId: string;
  eventType: string | null;
  payload: unknown;
  signatureOk: boolean;
}): Promise<RecordedEvent> {
  const db = createServiceClient();
  const externalId = input.externalId.slice(0, 200);
  const { data, error } = await db
    .from("payment_webhook_events")
    .insert({
      gateway: input.gateway,
      account_id: input.accountId,
      external_id: externalId,
      event_type: input.eventType,
      payload: input.payload ?? null,
      signature_ok: input.signatureOk,
    })
    .select("id")
    .maybeSingle();
  if (data?.id) return { id: data.id as string, duplicate: false };
  if (error && error.code !== "23505") throw new Error(`webhook event: ${error.message}`);
  const { data: existing, error: readError } = await db
    .from("payment_webhook_events")
    .select("id, processed_at")
    .eq("gateway", input.gateway)
    .eq("external_id", externalId)
    .maybeSingle();
  if (readError || !existing) throw new Error(`webhook event: ${readError?.message ?? "missing"}`);
  return { id: existing.id as string, duplicate: existing.processed_at != null };
}

export async function finishWebhookEvent(id: string, error: string | null): Promise<void> {
  await createServiceClient()
    .from("payment_webhook_events")
    .update({ processed_at: new Date().toISOString(), error })
    .eq("id", id);
}
