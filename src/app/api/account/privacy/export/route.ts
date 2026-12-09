import { NextResponse } from "next/server";
import { accountFail } from "@/lib/account/api.server";
import { auditAccount } from "@/lib/account/company.server";
import { buildExport, exportedRecently } from "@/lib/account/privacy.server";
import { guardSelf } from "@/lib/account/self-api.server";
import { enqueueEmail } from "@/lib/email/enqueue.server";
import { noStoreHeaders } from "@/lib/security/http-cache";
import { isServiceRoleConfigured } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Downloads the caller's data as JSON (portable, machine-readable; no archive dependency). POST + origin check so a
 * cross-site link cannot burn the once-a-day quota. The quota lives in the audit log (shared across instances).
 */
export async function POST(request: Request) {
  const g = await guardSelf(request, { bucket: "privacy-export", max: 5, windowMs: 60 * 60_000, withBody: false });
  if (g.res) return g.res;
  const { ctx } = g;
  if (!isServiceRoleConfigured()) return accountFail("unavailable", 503);
  if (await exportedRecently(ctx.user.id).catch(() => true)) return accountFail("export_limit", 429);

  const data = await buildExport(ctx.supabase, ctx.user).catch(() => null);
  if (!data) return accountFail("unavailable", 503);
  await auditAccount({ userId: ctx.user.id, companyId: null, action: "privacy.export", ipKey: ctx.ipKey });
  if (ctx.user.email) {
    void enqueueEmail({ to: ctx.user.email, template: "exported", locale: ctx.profile.locale, toUserId: ctx.user.id, params: { path: "/account/privacy" } });
  }
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      ...noStoreHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="oboya-account-export-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}
