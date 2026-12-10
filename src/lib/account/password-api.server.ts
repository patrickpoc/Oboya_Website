import "server-only";

import { NextResponse } from "next/server";
import { getAccountAuthFlags } from "@/lib/account/authFlags.server";
import { accountClientKey, accountFail, readAccountBody } from "@/lib/account/api.server";
import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServiceClient, isServiceRoleConfigured } from "@/lib/supabase/admin";

/** Common gate for password routes: flag off => 404, then origin + bounded JSON + IP limit. */
export async function passwordGate(request: Request, bucket: string, maxPerIp = 20): Promise<{ res: Response } | { body: unknown }> {
  if (!getAccountAuthFlags().password) return { res: new NextResponse(null, { status: 404 }) };
  if (!isSupabaseConfigured() || !isServiceRoleConfigured()) return { res: accountFail("unavailable", 503) };
  const read = await readAccountBody(request);
  if (read.res) return { res: read.res };
  if (await authRateLimited(`${bucket}-ip`, accountClientKey(request), maxPerIp, 10 * 60_000)) return { res: accountFail("rateLimited", 429) };
  return { body: read.body };
}

/**
 * Marks the account as having a password (service role only; never user_metadata, which the user can edit).
 * Best effort: a failure only means the create-password step is offered again at the next code sign-in.
 */
export async function markHasPassword(userId: string, appMetadata: Record<string, unknown> | undefined): Promise<void> {
  try {
    await createServiceClient().auth.admin.updateUserById(userId, { app_metadata: { ...appMetadata, has_password: true } });
  } catch {
    /* see above */
  }
}
