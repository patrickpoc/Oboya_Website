import { getPaymentsOps } from "@/lib/cms/payments/gateways.server";
import { json, paymentsRoute } from "@/lib/cms/payments/route.server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = paymentsRoute("view", async () => json({ ok: true, ...(await getPaymentsOps()) }));
