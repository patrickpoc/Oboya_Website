import { NextResponse } from "next/server";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import {
  isSavedViewScope,
  parseSavedViewInput,
  rowToSavedView,
} from "@/lib/cms/saved-views";
import { canAccessUser } from "@/lib/cms/permissions/matrix";
import { createClient } from "@/lib/supabase/server";

const COLUMNS = "id, user_id, scope, name, filters, columns, sort, shared";

/** Own views plus views other staff shared; RLS enforces the same on the database. */
export async function GET(request: Request) {
  const auth = await cmsGuard("customers", "view");
  if ("response" in auth) return auth.response;

  const scope = new URL(request.url).searchParams.get("scope");
  if (!isSavedViewScope(scope)) {
    return NextResponse.json({ error: "Invalid scope" }, { status: 400 });
  }
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("cms_saved_views")
      .select(COLUMNS)
      .eq("scope", scope)
      .or(`user_id.eq.${auth.user.id},shared.eq.true`)
      .order("name");
    if (error) throw new Error(error.message);
    return NextResponse.json({
      ok: true,
      views: (data ?? []).map((row) => rowToSavedView(row, auth.user.id)),
    });
  } catch (error) {
    console.error("Failed to list saved views:", error);
    return NextResponse.json({ error: "Failed to list saved views" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await cmsGuard("customers", "view");
  if ("response" in auth) return auth.response;

  const input = parseSavedViewInput(await request.json().catch(() => null));
  if (!input) return NextResponse.json({ error: "Invalid view" }, { status: 400 });
  // Sharing a view with the team is an edit; personal views only need view access.
  if (input.shared && !canAccessUser(auth.user, "customers", "edit")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("cms_saved_views")
      .insert({ ...input, user_id: auth.user.id })
      .select(COLUMNS)
      .single();
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true, view: rowToSavedView(data, auth.user.id) });
  } catch (error) {
    console.error("Failed to create saved view:", error);
    return NextResponse.json({ error: "Failed to create saved view" }, { status: 500 });
  }
}
