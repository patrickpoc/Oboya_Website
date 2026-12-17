import { NextResponse } from "next/server";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { noStoreHeaders } from "@/lib/security/http-cache";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { isPaymentsEnabled } from "@/lib/shop/payments/accounts.server";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Poll target of the return page. Reads under RLS: only members of the order's company see the attempt. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isPaymentsEnabled()) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  const auth = await requireCustomerApi();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const supabase = await createClient();
  const { data: attempt } = await supabase
    .from("payment_attempts")
    .select("id, order_id, status, amount, currency, payment_method_id, payment_type, installments, redirect_url, expires_at")
    .eq("id", id)
    .maybeSingle();
  if (!attempt) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStoreHeaders });
  const { data: order } = await supabase
    .from("customer_orders")
    .select("reference, status, payment_status")
    .eq("id", attempt.order_id)
    .maybeSingle();
  if (!order) return NextResponse.json({ error: "not_found" }, { status: 404, headers: noStoreHeaders });

  return NextResponse.json(
    {
      attemptId: attempt.id,
      orderId: attempt.order_id,
      reference: order.reference,
      status: attempt.status,
      orderStatus: order.status,
      paymentStatus: order.payment_status,
      amount: attempt.amount,
      currency: attempt.currency,
      paymentMethod: attempt.payment_method_id,
      paymentType: attempt.payment_type,
      installments: attempt.installments,
      expiresAt: attempt.expires_at,
      // Only while the customer can still pay.
      redirectUrl: ["created", "redirected", "pending", "rejected"].includes(attempt.status) ? attempt.redirect_url : null,
    },
    { headers: noStoreHeaders }
  );
}
