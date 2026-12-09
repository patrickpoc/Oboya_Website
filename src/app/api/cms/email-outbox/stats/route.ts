import { NextResponse } from "next/server";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import { getOutboxStats } from "@/lib/cms/server/email-outbox.server";
import { computeWarnings } from "@/lib/cms/email-outbox/model";
import { noStoreHeaders } from "@/lib/security/http-cache";
import { isServiceRoleConfigured } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await cmsGuard("settings", "view");
  if ("response" in auth) return auth.response;
  if (!isServiceRoleConfigured()) return NextResponse.json({ error: "Service unavailable" }, { status: 503, headers: noStoreHeaders });
  try {
    const stats = await getOutboxStats();
    return NextResponse.json({ ok: true, stats, warnings: computeWarnings(stats) }, { headers: noStoreHeaders });
  } catch {
    return NextResponse.json({ error: "Request failed" }, { status: 500, headers: noStoreHeaders });
  }
}
