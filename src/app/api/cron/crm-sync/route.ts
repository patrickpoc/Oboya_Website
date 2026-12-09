import { NextResponse } from "next/server";
import { isValidBearer } from "@/lib/crm/bearer";
import { isCrmForwardingConfigured, syncPendingCrmBatch } from "@/lib/crm/forward.server";
import { isOrderStatusSyncConfigured, syncPendingOrderStatusBatch } from "@/lib/crm/order-status.server";

export const maxDuration = 60;

export async function GET(request: Request) {
  if (!isValidBearer(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const leadsOn = isCrmForwardingConfigured();
  const ordersOn = isOrderStatusSyncConfigured();
  if (!leadsOn && !ordersOn) {
    return NextResponse.json({ ok: true, disabled: true });
  }
  try {
    const result = leadsOn ? await syncPendingCrmBatch({ limit: 25, maxAttempts: 8 }) : {};
    const orders = ordersOn ? await syncPendingOrderStatusBatch(25) : undefined;
    return NextResponse.json({ ok: true, ...result, ...(orders ? { orders } : {}) });
  } catch {
    console.error("CRM sync cron failed");
    return NextResponse.json({ error: "Sync failed" }, { status: 500 });
  }
}
