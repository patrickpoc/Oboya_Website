import "server-only";

import type { SupabaseClient, User } from "@supabase/supabase-js";
import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { accountClientKey, accountFail, readAccountBody } from "@/lib/account/api.server";
import { requireCustomerApi } from "@/lib/account/dal.server";
import type { CustomerProfile } from "@/lib/account/types";
import { isSameOrigin } from "@/lib/security/public-request";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export type SelfCtx = { user: User; profile: CustomerProfile; supabase: SupabaseClient; body: Record<string, unknown>; ipKey: string };

/** Guard for per-user mutations (profile, consents, privacy): origin -> bounded JSON -> customer session -> rate limit. */
export async function guardSelf(
  request: Request,
  opts: { bucket: string; max: number; windowMs: number; withBody?: boolean }
): Promise<{ res: Response; ctx?: undefined } | { res?: undefined; ctx: SelfCtx }> {
  if (!isSupabaseConfigured()) return { res: accountFail("unavailable", 503) };
  let body: Record<string, unknown> = {};
  if (opts.withBody === false) {
    if (!isSameOrigin(request)) return { res: accountFail("forbidden", 403) };
  } else {
    const read = await readAccountBody(request, 2048);
    if (read.res) return { res: read.res };
    if (!read.body || typeof read.body !== "object" || Array.isArray(read.body)) return { res: accountFail("invalidBody", 400) };
    body = read.body as Record<string, unknown>;
  }
  const auth = await requireCustomerApi();
  if (!auth.ok) return { res: accountFail(auth.error, auth.status) };
  const ipKey = accountClientKey(request);
  if (await authRateLimited(opts.bucket, `${auth.user.id}:${ipKey}`, opts.max, opts.windowMs)) return { res: accountFail("rateLimited", 429) };
  return { ctx: { user: auth.user, profile: auth.profile, supabase: await createClient(), body, ipKey } };
}
