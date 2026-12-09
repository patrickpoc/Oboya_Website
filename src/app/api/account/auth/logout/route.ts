import { accountFail, accountJson } from "@/lib/account/api.server";
import { isSameOrigin } from "@/lib/security/public-request";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return accountFail("forbidden", 403);
  if (!isSupabaseConfigured()) return accountJson({ ok: true });
  const supabase = await createClient();
  await supabase.auth.signOut();
  return accountJson({ ok: true });
}
