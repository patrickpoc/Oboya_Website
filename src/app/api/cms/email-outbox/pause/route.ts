import { NextResponse } from "next/server";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import { setEmailPaused } from "@/lib/cms/server/email-outbox.server";
import { auditChange } from "@/lib/cms/server/audit-logs.server";
import { parsePause } from "@/lib/cms/email-outbox/model";
import { noStoreHeaders } from "@/lib/security/http-cache";

export const dynamic = "force-dynamic";

/** Pause / resume all transactional sending (worker honours `email.paused`). */
export async function POST(request: Request) {
  const auth = await cmsGuard("settings", "edit");
  if ("response" in auth) return auth.response;
  const paused = parsePause(await request.json().catch(() => null));
  if (paused === null) return NextResponse.json({ error: "Invalid body" }, { status: 400, headers: noStoreHeaders });
  try {
    await setEmailPaused(paused);
  } catch {
    return NextResponse.json({ error: "Request failed" }, { status: 500, headers: noStoreHeaders });
  }
  await auditChange({
    user: auth.user, module: "settings", entityType: "email_outbox", entityId: "email.paused",
    action: paused ? "email.pause" : "email.resume", details: paused ? "Email sending paused" : "Email sending resumed",
  });
  return NextResponse.json({ ok: true, paused }, { headers: noStoreHeaders });
}
