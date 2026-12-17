import "server-only";

import { createServiceClient } from "@/lib/supabase/admin";
import type { ApplyEventPayload } from "./mercadopago-map";
import { notifyPaymentStatus } from "./notify.server";
import type { AttemptStatus } from "./types";

export type ApplyEventResult = {
  applied: boolean;
  reason?: "stale" | "noop";
  status: AttemptStatus;
  orderId?: string;
  orderStatus?: string;
  paymentStatus?: string;
  oversold?: boolean;
  reference?: string;
};

type RpcResult = {
  applied: boolean;
  reason?: "stale" | "noop";
  status: AttemptStatus;
  order_id?: string;
  order_status?: string;
  payment_status?: string;
  oversold?: boolean;
  reference?: string;
};

/** One idempotent, monotonic transition (payment_apply_event). Releases/commits reserved stock inside the RPC. */
export async function applyPaymentEvent(payload: Partial<ApplyEventPayload> & { attempt_id: string; status: AttemptStatus }, options: { notify?: boolean } = {}): Promise<ApplyEventResult> {
  const { data, error } = await createServiceClient().rpc("payment_apply_event", { p: payload });
  if (error) throw new Error(`payment_apply_event: ${error.message}`);
  const r = data as RpcResult;
  if (r.applied && r.order_id && options.notify !== false) {
    await notifyPaymentStatus({ attemptId: payload.attempt_id, orderId: r.order_id, status: r.status, reference: r.reference });
  }
  return {
    applied: r.applied,
    reason: r.reason,
    status: r.status,
    orderId: r.order_id,
    orderStatus: r.order_status,
    paymentStatus: r.payment_status,
    oversold: r.oversold,
    reference: r.reference,
  };
}
