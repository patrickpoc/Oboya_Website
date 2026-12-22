import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { z } from "zod";
import { accountClientKey, accountFail, accountJson, readAccountBody } from "@/lib/account/api.server";
import { WORLD_COUNTRIES } from "@/lib/contact/world-countries";
import { bootstrapCustomer } from "@/lib/account/bootstrap.server";
import { isServiceRoleConfigured } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const schema = z.object({
  country: z.string().length(2).transform((v) => v.toUpperCase()).refine((v) => WORLD_COUNTRIES.some((c) => c.code === v)),
  locale: z.enum(["en", "pt-BR", "es", "zh-CN"]).default("en"),
});

/** After verifyOtp: creates the customer profile (service role), tags app_metadata, records consent, links history. */
export async function POST(request: Request) {
  if (!isSupabaseConfigured() || !isServiceRoleConfigured()) return accountFail("unavailable", 503);
  const read = await readAccountBody(request);
  if (read.res) return read.res;
  if (await authRateLimited("bootstrap-ip", accountClientKey(request), 30, 10 * 60_000)) return accountFail("rateLimited", 429);

  const parsed = schema.safeParse(read.body);
  if (!parsed.success) return accountFail("validation", 400);

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data?.user;
  if (!user) return accountFail("auth_required", 401);
  if (await authRateLimited("bootstrap-user", user.id, 10, 10 * 60_000)) return accountFail("rateLimited", 429);

  const r = await bootstrapCustomer(supabase, user, {
    country: parsed.data.country,
    locale: parsed.data.locale,
    ipKey: accountClientKey(request),
  });
  if (!r.ok) {
    // A staff identity never keeps a customer session.
    if (r.error === "staff_account") await supabase.auth.signOut();
    return accountFail(r.error, r.status);
  }
  return accountJson({ ok: true, created: r.created, linked: r.linked, hasPassword: user.app_metadata?.has_password === true });
}
