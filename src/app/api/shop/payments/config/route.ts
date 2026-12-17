import { NextResponse } from "next/server";
import { isServiceRoleConfigured } from "@/lib/supabase/admin";
import { noStoreHeaders } from "@/lib/security/http-cache";
import { paymentsBaseUrl } from "@/lib/shop/payments/base-url";
import { isPaymentsEnabled, listPaymentAccounts, toPublicGateways } from "@/lib/shop/payments/accounts.server";

export const runtime = "nodejs";

/** Public: which markets can pay online. Never exposes accounts, routes or credentials state. */
export async function GET(request: Request) {
  const off = NextResponse.json({ enabled: false, gateways: [] }, { headers: noStoreHeaders });
  if (!isPaymentsEnabled() || !paymentsBaseUrl(request) || !isServiceRoleConfigured()) return off;
  try {
    const gateways = toPublicGateways(await listPaymentAccounts());
    return NextResponse.json({ enabled: gateways.length > 0, gateways }, { headers: noStoreHeaders });
  } catch (error) {
    console.error("payments config failed:", error instanceof Error ? error.message : "unknown");
    return off;
  }
}
