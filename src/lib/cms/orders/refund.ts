import type { ParseResult } from "@/lib/cms/customers/validation";
import { isUuid } from "@/lib/cms/customers/validation";

export type RefundInput = { attemptId: string; /** client-generated per click; the server uses it as the refund row id (dedupes double clicks) */ requestId: string; /** null = refund everything still refundable */ amount: number | null; reason: string | null };

export const REFUNDABLE_STATUSES = ["approved", "partially_refunded"] as const;

export function parseRefundBody(raw: unknown): ParseResult<RefundInput> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Invalid body" };
  const body = raw as Record<string, unknown>;
  if (typeof body.attemptId !== "string" || !isUuid(body.attemptId)) return { ok: false, error: "Invalid attempt" };
  if (body.requestId !== undefined && (typeof body.requestId !== "string" || !isUuid(body.requestId))) return { ok: false, error: "Invalid request id" };
  let amount: number | null = null;
  if (body.amount !== undefined && body.amount !== null && body.amount !== "") {
    const n = typeof body.amount === "number" ? body.amount : Number(body.amount);
    if (!Number.isFinite(n) || n <= 0 || n > 1e9 || Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) {
      return { ok: false, error: "Invalid amount" };
    }
    amount = Math.round(n * 100) / 100;
  }
  let reason: string | null = null;
  if (body.reason !== undefined && body.reason !== null) {
    if (typeof body.reason !== "string" || body.reason.length > 500) return { ok: false, error: "Invalid reason" };
    reason = body.reason.trim() || null;
  }
  return { ok: true, value: { attemptId: body.attemptId, requestId: typeof body.requestId === "string" ? body.requestId : crypto.randomUUID(), amount, reason } };
}
