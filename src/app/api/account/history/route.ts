import { accountFail, accountJson } from "@/lib/account/api.server";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { listHistory } from "@/lib/account/history.server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

/** GET /api/account/history — read-only legacy quote requests linked to the caller's e-mail (safe projection). */
export async function GET() {
  if (!isSupabaseConfigured()) return accountFail("unavailable", 503);
  const auth = await requireCustomerApi();
  if (!auth.ok) return accountFail(auth.error, auth.status);
  return accountJson({ entries: await listHistory() });
}
