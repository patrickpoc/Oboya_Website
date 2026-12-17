import { NextResponse } from "next/server";
import { isValidBearer } from "@/lib/crm/bearer";
import { reconcilePayments } from "@/lib/shop/payments/reconcile.server";

export const maxDuration = 60;

export async function GET(request: Request) {
  if (!isValidBearer(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await reconcilePayments()) });
  } catch {
    console.error("Payments reconcile cron failed");
    return NextResponse.json({ error: "Reconcile failed" }, { status: 500 });
  }
}
