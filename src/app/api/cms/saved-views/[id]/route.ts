import { NextResponse } from "next/server";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import { parseSavedViewInput, rowToSavedView } from "@/lib/cms/saved-views";
import { canAccessUser } from "@/lib/cms/permissions/matrix";
import { createClient } from "@/lib/supabase/server";

const COLUMNS = "id, user_id, scope, name, filters, columns, sort, shared";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Ctx = { params: Promise<{ id: string }> };

/** Only the owner can change or delete a view (also enforced by RLS). */
export async function PATCH(request: Request, { params }: Ctx) {
  const auth = await cmsGuard("customers", "view");
  if ("response" in auth) return auth.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const patch = parseSavedViewInput(await request.json().catch(() => null), true);
  if (!patch || Object.keys(patch).length === 0 || patch.scope !== undefined) {
    return NextResponse.json({ error: "Invalid view" }, { status: 400 });
  }
  if (patch.shared && !canAccessUser(auth.user, "customers", "edit")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("cms_saved_views")
      .update(patch)
      .eq("id", id)
      .eq("user_id", auth.user.id)
      .select(COLUMNS)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ ok: true, view: rowToSavedView(data, auth.user.id) });
  } catch (error) {
    console.error("Failed to update saved view:", error);
    return NextResponse.json({ error: "Failed to update saved view" }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: Ctx) {
  const auth = await cmsGuard("customers", "view");
  if ("response" in auth) return auth.response;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("cms_saved_views")
      .delete()
      .eq("id", id)
      .eq("user_id", auth.user.id)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Failed to delete saved view:", error);
    return NextResponse.json({ error: "Failed to delete saved view" }, { status: 500 });
  }
}
