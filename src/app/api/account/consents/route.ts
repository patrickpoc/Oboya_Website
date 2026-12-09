import { accountFail, accountJson } from "@/lib/account/api.server";
import { auditAccount } from "@/lib/account/company.server";
import { guardSelf } from "@/lib/account/self-api.server";
import { hashClientIpKeyed } from "@/lib/security/client-ip";
import { PRIVACY_NOTICE_VERSION } from "@/lib/security/privacy-notice";

export const dynamic = "force-dynamic";

/**
 * Records a consent decision. `privacy` = accepting the current notice version (re-consent banner);
 * `marketing` = opt-in/out, stored with the notice version and timestamp. The version is always server-side.
 */
export async function POST(request: Request) {
  const g = await guardSelf(request, { bucket: "consents", max: 20, windowMs: 10 * 60_000 });
  if (g.res) return g.res;
  const { ctx } = g;
  const kind = ctx.body.kind;
  if (kind !== "privacy" && kind !== "marketing") return accountFail("validation", 400);
  const granted = kind === "privacy" ? true : ctx.body.granted;
  if (typeof granted !== "boolean") return accountFail("validation", 400);

  let ipHash: string | null = null;
  try { ipHash = hashClientIpKeyed(ctx.ipKey); } catch { /* optional */ }
  const { error } = await ctx.supabase.rpc("customer_record_consent", {
    p_kind: kind, p_version: PRIVACY_NOTICE_VERSION, p_granted: granted, p_ip_hash: ipHash,
  });
  if (error) return accountFail(error.code === "42501" ? "forbidden" : "unavailable", error.code === "42501" ? 403 : 503);
  void auditAccount({ userId: ctx.user.id, companyId: null, action: `consent.${kind}`, meta: { granted, version: PRIVACY_NOTICE_VERSION }, ipKey: ctx.ipKey });
  return accountJson({ ok: true, kind, granted, version: PRIVACY_NOTICE_VERSION });
}
