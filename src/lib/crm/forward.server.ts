import "server-only";
import { after } from "next/server";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";
import type { FormSubmission } from "@/lib/cms/types";
import {
  buildLeadPayload,
  classifyCrmResponse,
  serializeLeadPayload,
  signLeadBody,
  validateCrmUrl,
  MIN_SECRET_LENGTH,
} from "./contract.mjs";

const TIMEOUT_MS = 8000;
const DEFAULT_MAX_ATTEMPTS = 8;
const PENDING_MIN_AGE_MS = 5 * 60 * 1000;
const CONCURRENCY = 5;

type ForwardInput = Pick<FormSubmission, "id" | "type" | "data" | "createdAt">;
export type ForwardOutcome = "sent" | "retry" | "failed" | "skipped";

function crmUrl(): URL | null {
  return validateCrmUrl(process.env.CRM_INBOUND_URL, process.env.NODE_ENV === "production");
}

function hasValidSecret() {
  return (process.env.INBOUND_LEADS_SECRET?.trim().length ?? 0) >= MIN_SECRET_LENGTH;
}

export function isCrmForwardingConfigured(): boolean {
  return Boolean(
    crmUrl() && hasValidSecret() && isServiceRoleConfigured()
  );
}

async function writeStatus(id: string, patch: Record<string, unknown>) {
  try {
    let query = createServiceClient()
      .from("cms_form_submissions")
      .update(patch)
      .eq("id", id);
    // Never regress a row that is already `sent` (late retry / duplicate send).
    if (patch.crm_sync_status !== "sent") query = query.neq("crm_sync_status", "sent");
    const { error } = await query;
    if (error) console.warn("CRM sync status update failed:", error.code ?? "unknown");
  } catch {
    console.warn("CRM sync status update failed");
  }
}

/** Sends one submission and records the result. Never logs secrets, body or CRM response. */
export async function forwardSubmission(
  submission: ForwardInput,
  opts: { attempts?: number; maxAttempts?: number } = {}
): Promise<ForwardOutcome> {
  const attempts = opts.attempts ?? 0;
  const maxAttempts = opts.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;

  const url = crmUrl();
  const secret = process.env.INBOUND_LEADS_SECRET?.trim();
  if (!url || !secret || !hasValidSecret() || !isServiceRoleConfigured()) {
    if (isServiceRoleConfigured()) {
      await writeStatus(submission.id, {
        crm_sync_status: "skipped",
        crm_last_error: "not_configured",
      });
    }
    return "skipped";
  }

  const built = buildLeadPayload(submission);
  if (!built.ok) {
    await writeStatus(submission.id, {
      crm_sync_status: built.status,
      crm_last_error: built.reason.slice(0, 200),
    });
    return built.status;
  }

  const body = serializeLeadPayload(built.payload);
  const signature = signLeadBody(secret, body, Math.floor(Date.now() / 1000));
  let result: number | "network" | "timeout";
  try {
    const res = await fetch(url, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "Content-Type": "application/json",
        "X-Oboya-Signature": signature,
        "Idempotency-Key": submission.id,
      },
      body,
    });
    result = res.status;
  } catch (error) {
    result = error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network";
  }

  const verdict = classifyCrmResponse(result);
  const label = typeof result === "number" ? `http_${result}` : result;
  const nextAttempts = attempts + 1;

  if (verdict === "sent") {
    await writeStatus(submission.id, {
      crm_sync_status: "sent",
      crm_sync_attempts: nextAttempts,
      crm_synced_at: new Date().toISOString(),
      crm_last_error: null,
    });
    return "sent";
  }
  if (verdict === "retry" && nextAttempts < maxAttempts) {
    await writeStatus(submission.id, {
      crm_sync_status: "pending",
      crm_sync_attempts: nextAttempts,
      crm_last_error: label,
    });
    return "retry";
  }
  const error =
    verdict === "retry"
      ? `max_attempts:${label}`
      : typeof result === "number" && result >= 300 && result < 400
        ? `redirect_${result}`
        : label;
  await writeStatus(submission.id, {
    crm_sync_status: "failed",
    crm_sync_attempts: nextAttempts,
    crm_last_error: error.slice(0, 200),
  });
  return "failed";
}

/** Fire-and-forget after the response. Never throws. */
export function scheduleCrmForward(submission: ForwardInput): void {
  try {
    after(async () => {
      try {
        await forwardSubmission(submission);
      } catch {
        console.warn("CRM forward failed");
      }
    });
  } catch {
    console.warn("CRM forward could not be scheduled");
  }
}

export async function syncPendingCrmBatch({
  limit = 25,
  maxAttempts = DEFAULT_MAX_ATTEMPTS,
}: { limit?: number; maxAttempts?: number } = {}) {
  const totals = { processed: 0, sent: 0, retried: 0, failed: 0 };
  const cutoff = new Date(Date.now() - PENDING_MIN_AGE_MS).toISOString();
  const { data, error } = await createServiceClient()
    .from("cms_form_submissions")
    .select("id, type, data, created_at, crm_sync_attempts")
    .eq("crm_sync_status", "pending")
    .lt("created_at", cutoff)
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) throw new Error(`crm batch query failed: ${error.code ?? "unknown"}`);

  const rows = data ?? [];
  for (let i = 0; i < rows.length; i += CONCURRENCY) {
    const outcomes = await Promise.all(
      rows.slice(i, i + CONCURRENCY).map((row) =>
        forwardSubmission(
          {
            id: row.id as string,
            type: row.type as FormSubmission["type"],
            data: (row.data ?? {}) as Record<string, unknown>,
            createdAt: row.created_at as string,
          },
          { attempts: (row.crm_sync_attempts as number) ?? 0, maxAttempts }
        ).catch(() => "failed" as ForwardOutcome)
      )
    );
    for (const o of outcomes) {
      totals.processed++;
      if (o === "sent") totals.sent++;
      else if (o === "retry") totals.retried++;
      else if (o === "failed") totals.failed++;
    }
  }
  return totals;
}
