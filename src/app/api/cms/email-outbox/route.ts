import { NextResponse } from "next/server";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import { listOutbox } from "@/lib/cms/server/email-outbox.server";
import { parseOutboxQuery } from "@/lib/cms/email-outbox/model";
import { noStoreHeaders } from "@/lib/security/http-cache";
import { isServiceRoleConfigured } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Filterable outbox list; recipients are masked server-side. Panel lives in the settings module. */
export async function GET(request: Request) {
  const auth = await cmsGuard("settings", "view");
  if ("response" in auth) return auth.response;
  if (!isServiceRoleConfigured()) return NextResponse.json({ error: "Service unavailable" }, { status: 503, headers: noStoreHeaders });
  const query = parseOutboxQuery(new URL(request.url).searchParams);
  try {
    return NextResponse.json({ ok: true, ...(await listOutbox(query)), page: query.page, limit: query.limit }, { headers: noStoreHeaders });
  } catch {
    return NextResponse.json({ error: "Request failed" }, { status: 500, headers: noStoreHeaders });
  }
}
