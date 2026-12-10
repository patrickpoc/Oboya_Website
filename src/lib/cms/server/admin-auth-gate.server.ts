import "server-only";

import { accountClientKey, accountFail, readAccountBody } from "@/lib/account/api.server";
import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

/** Admin login/forgot gate: Supabase configured, same origin, bounded JSON, shared per-IP limit. */
export async function adminAuthGate(
  request: Request,
  bucket: string,
  maxPerIp: number
): Promise<{ res: Response } | { body: unknown; ip: string }> {
  if (!isSupabaseConfigured()) return { res: accountFail("unavailable", 503) };
  const read = await readAccountBody(request);
  if (read.res) return { res: read.res };
  const ip = accountClientKey(request);
  if (await authRateLimited(`${bucket}-ip`, ip, maxPerIp, 10 * 60_000)) return { res: accountFail("rateLimited", 429) };
  return { body: read.body, ip };
}
