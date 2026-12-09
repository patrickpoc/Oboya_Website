import { NextResponse } from "next/server";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import { applyOutboxAction } from "@/lib/cms/server/email-outbox.server";
import { auditChange } from "@/lib/cms/server/audit-logs.server";
import { isUuid, parseOutboxAction } from "@/lib/cms/email-outbox/model";
import { noStoreHeaders } from "@/lib/security/http-cache";
import { isServiceRoleConfigured } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Retry (failed/cancelled) or cancel (queued) one outbox item. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await cmsGuard("settings", "edit");
  if ("response" in auth) return auth.response;
  const { id } = await ctx.params;
  if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404, headers: noStoreHeaders });
  const parsed = parseOutboxAction(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: "Invalid action" }, { status: 400, headers: noStoreHeaders });
  if (!isServiceRoleConfigured()) return NextResponse.json({ error: "Service unavailable" }, { status: 503, headers: noStoreHeaders });
  try {
    if (!(await applyOutboxAction(id, parsed.action))) {
      return NextResponse.json({ error: "Item is not in a state that allows this action" }, { status: 409, headers: noStoreHeaders });
    }
  } catch {
    return NextResponse.json({ error: "Request failed" }, { status: 500, headers: noStoreHeaders });
  }
  await auditChange({
    user: auth.user, module: "settings", entityType: "email_outbox", entityId: id,
    action: `email.${parsed.action}`, details: `Email outbox item ${parsed.action}`,
  });
  return NextResponse.json({ ok: true }, { headers: noStoreHeaders });
}
