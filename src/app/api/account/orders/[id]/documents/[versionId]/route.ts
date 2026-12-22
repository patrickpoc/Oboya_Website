import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { NextResponse } from "next/server";
import { accountFail } from "@/lib/account/api.server";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { findVisibleOrder } from "@/lib/account/order-actions.server";
import { isUuid } from "@/lib/account/orders.server";
import { noStoreHeaders } from "@/lib/security/http-cache";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; versionId: string }> };

const BUCKET = "customer-documents";
const SIGNED_URL_TTL_S = 60;

/**
 * GET /api/account/orders/[id]/documents/[versionId] → 302 to a 60 s signed URL of the quote PDF.
 * Membership is proven by the RLS read of the version; the path must live under the order's company prefix.
 */
export async function GET(_request: Request, { params }: Ctx) {
  if (!isSupabaseConfigured()) return accountFail("unavailable", 503);
  const auth = await requireCustomerApi();
  if (!auth.ok) return accountFail(auth.error, auth.status);
  if (await authRateLimited("order-document", auth.user.id, 60, 60 * 60 * 1000)) return accountFail("rateLimited", 429);
  const { id, versionId } = await params;
  if (!isUuid(versionId)) return accountFail("notFound", 404);
  const order = await findVisibleOrder(id);
  if (!order) return accountFail("notFound", 404);
  const db = await createClient();
  const { data: version } = await db.from("customer_quote_versions").select("document_path")
    .eq("id", versionId).eq("order_id", order.id).neq("status", "draft").maybeSingle();
  const path = typeof version?.document_path === "string" ? version.document_path : "";
  if (!path || !path.startsWith(`company/${order.company_id}/`) || path.includes("..")) return accountFail("notFound", 404);
  if (!isServiceRoleConfigured()) return accountFail("unavailable", 503);
  const { data, error } = await createServiceClient().storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_TTL_S);
  if (error || !data?.signedUrl) return accountFail("notFound", 404);
  return NextResponse.redirect(data.signedUrl, { status: 302, headers: noStoreHeaders });
}
