import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { z } from "zod";
import { accountClientKey, accountFail, accountJson, readAccountBody } from "@/lib/account/api.server";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { performCustomerTransition } from "@/lib/account/order-actions.server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const schema = z.object({
  action: z.enum(["accept", "decline", "request_revision", "cancel"]),
  message: z.string().trim().max(5000).optional(),
  consent: z.boolean().optional(),
});

/** POST /api/account/orders/[id]/transition — customer actions via customer_order_transition (role >= buyer). */
export async function POST(request: Request, { params }: Ctx) {
  if (!isSupabaseConfigured()) return accountFail("unavailable", 503);
  const read = await readAccountBody(request, 16 * 1024);
  if (read.res) return read.res;
  const parsed = schema.safeParse(read.body);
  if (!parsed.success) return accountFail("invalidBody", 400);
  const auth = await requireCustomerApi();
  if (!auth.ok) return accountFail(auth.error, auth.status);
  if (await authRateLimited("order-transition", auth.user.id, 30, 60 * 60 * 1000)) return accountFail("rateLimited", 429);
  const { id } = await params;
  if (!id || id.length > 40) return accountFail("notFound", 404);
  const { action, message, consent } = parsed.data;
  if (action === "accept" && consent !== true) return accountFail("consentRequired", 400);
  if (action === "request_revision" && !message) return accountFail("messageRequired", 400);
  const result = await performCustomerTransition({
    idOrReference: id, action, message: message || null, consent, ip: accountClientKey(request), user: auth.user, profile: auth.profile,
  });
  if (!result.ok) return accountFail(result.error, result.status);
  return accountJson({ ok: true, status: result.status, reference: result.reference, id: result.id });
}
