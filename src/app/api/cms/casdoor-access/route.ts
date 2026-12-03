import { NextResponse } from "next/server";
import { listCasdoorAccessRequests } from "@/lib/cms/server/casdoor.server";
import { cmsGuardSuperAdmin } from "@/lib/cms/server/require-cms-auth";
import { isServiceRoleConfigured } from "@/lib/supabase/admin";

/** Casdoor sign-in / link review queue (Super Admin only). */
export async function GET() {
  const auth = await cmsGuardSuperAdmin();
  if ("response" in auth) return auth.response;

  if (!isServiceRoleConfigured()) {
    return NextResponse.json({ requests: [] });
  }

  try {
    const requests = await listCasdoorAccessRequests();
    return NextResponse.json({ requests });
  } catch (error) {
    console.error("Failed to list Casdoor access requests:", error);
    return NextResponse.json({ error: "Failed to load Casdoor requests" }, { status: 500 });
  }
}
