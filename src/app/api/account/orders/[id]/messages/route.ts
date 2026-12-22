import { authRateLimited } from "@/lib/security/auth-rate-limit.server";
import { z } from "zod";
import { accountFail, accountJson, readAccountBody } from "@/lib/account/api.server";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { postCustomerMessage } from "@/lib/account/messages.server";
import { markOrderMessagesRead } from "@/lib/account/order-actions.server";
import { loadOrderDetail } from "@/lib/account/orders.server";
import { isSameOrigin } from "@/lib/security/public-request";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** GET — thread (RLS). */
export async function GET(_request: Request, { params }: Ctx) {
  if (!isSupabaseConfigured()) return accountFail("unavailable", 503);
  const auth = await requireCustomerApi();
  if (!auth.ok) return accountFail(auth.error, auth.status);
  const { id } = await params;
  const order = await loadOrderDetail(id, auth.user.id);
  if (!order) return accountFail("notFound", 404);
  return accountJson({ messages: order.messages });
}

const schema = z.object({ body: z.string().trim().min(1).max(5000) });

/** POST — new customer message (role >= buyer, order not closed); staff notified via the outbox. 20/h per user (DB-backed count, service-role insert). */
export async function POST(request: Request, { params }: Ctx) {
  if (!isSupabaseConfigured()) return accountFail("unavailable", 503);
  const read = await readAccountBody(request, 16 * 1024);
  if (read.res) return read.res;
  const parsed = schema.safeParse(read.body);
  if (!parsed.success) return accountFail("invalidBody", 400);
  const auth = await requireCustomerApi();
  if (!auth.ok) return accountFail(auth.error, auth.status);
  if (await authRateLimited("order-message", auth.user.id, 20, 60 * 60 * 1000)) return accountFail("rateLimited", 429);
  const { id } = await params;
  const result = await postCustomerMessage({ idOrReference: id, body: parsed.data.body, user: auth.user, profile: auth.profile });
  if (!result.ok) return accountFail(result.error, result.status);
  return accountJson({ message: result.message }, 201);
}

/** PATCH — mark staff messages as read. */
export async function PATCH(request: Request, { params }: Ctx) {
  if (!isSupabaseConfigured()) return accountFail("unavailable", 503);
  if (!isSameOrigin(request)) return accountFail("forbidden", 403);
  const auth = await requireCustomerApi();
  if (!auth.ok) return accountFail(auth.error, auth.status);
  const { id } = await params;
  const result = await markOrderMessagesRead(id);
  if (!result.ok) return accountFail(result.error, result.status);
  return accountJson({ ok: true, updated: result.updated });
}
