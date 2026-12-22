import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { z } from "zod";
import { accountClientKey, accountFail, accountJson, readAccountBody } from "@/lib/account/api.server";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { WORLD_COUNTRIES } from "@/lib/contact/world-countries";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const schema = z.object({
  country: z.string().length(2).transform((v) => v.toUpperCase()).refine((v) => WORLD_COUNTRIES.some((c) => c.code === v)),
});

/** Changes the profile country (RPC clears country-specific documents on owned companies). */
export async function POST(request: Request) {
  if (!isSupabaseConfigured()) return accountFail("unavailable", 503);
  const read = await readAccountBody(request);
  if (read.res) return read.res;
  const auth = await requireCustomerApi();
  if (!auth.ok) return accountFail(auth.error, auth.status);
  if (await authRateLimited("country", `${auth.user.id}:${accountClientKey(request)}`, 10, 10 * 60_000)) return accountFail("rateLimited", 429);
  const parsed = schema.safeParse(read.body);
  if (!parsed.success) return accountFail("validation", 400);

  const supabase = await createClient();
  const { error } = await supabase.rpc("customer_update_country", { p_country: parsed.data.country });
  if (error) return accountFail("unavailable", 503);
  return accountJson({ ok: true, country: parsed.data.country });
}
