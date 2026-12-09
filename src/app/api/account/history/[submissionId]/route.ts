import { accountFail, accountJson } from "@/lib/account/api.server";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { loadHistoryDetail } from "@/lib/account/history.server";
import { isUuid } from "@/lib/account/orders.server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ submissionId: string }> };

/** GET /api/account/history/[submissionId] — 404 unless linked to the caller (S7). */
export async function GET(_request: Request, { params }: Ctx) {
  if (!isSupabaseConfigured()) return accountFail("unavailable", 503);
  const auth = await requireCustomerApi();
  if (!auth.ok) return accountFail(auth.error, auth.status);
  const { submissionId } = await params;
  if (!isUuid(submissionId)) return accountFail("notFound", 404);
  const entry = await loadHistoryDetail(submissionId);
  if (!entry) return accountFail("notFound", 404);
  return accountJson({ entry });
}
