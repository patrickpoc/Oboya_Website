import "server-only";

import { NextResponse } from "next/server";
import { getAccountAuthFlags } from "@/lib/account/authFlags.server";
import { accountClientKey, accountFail, accountRateLimited, readAccountBody } from "@/lib/account/api.server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { isServiceRoleConfigured } from "@/lib/supabase/admin";

/** Common gate for password routes: flag off => 404, then origin + bounded JSON + IP limit. */
export async function passwordGate(request: Request, bucket: string, maxPerIp = 20): Promise<{ res: Response } | { body: unknown }> {
  if (!getAccountAuthFlags().password) return { res: new NextResponse(null, { status: 404 }) };
  if (!isSupabaseConfigured() || !isServiceRoleConfigured()) return { res: accountFail("unavailable", 503) };
  const read = await readAccountBody(request);
  if (read.res) return { res: read.res };
  if (accountRateLimited(`${bucket}-ip`, accountClientKey(request), maxPerIp, 10 * 60_000)) return { res: accountFail("rateLimited", 429) };
  return { body: read.body };
}
