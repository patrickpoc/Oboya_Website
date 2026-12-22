import { NextResponse } from "next/server";
import { cronUnauthorized } from "@/lib/security/cron-auth";
import { reconcilePayments } from "@/lib/shop/payments/reconcile.server";

export const maxDuration = 60;

export async function GET(request: Request) {
  const denied = cronUnauthorized(request);
  if (denied) return denied;
  try {
    return NextResponse.json({ ok: true, ...(await reconcilePayments()) });
  } catch {
    console.error("Payments reconcile cron failed");
    return NextResponse.json({ error: "Reconcile failed" }, { status: 500 });
  }
}
