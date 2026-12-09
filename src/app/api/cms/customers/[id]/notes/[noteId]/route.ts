import { canAccessUser } from "@/lib/cms/permissions/matrix";
import { deleteNote } from "@/lib/cms/server/customers.server";
import { customerRoute, json } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

/** Authors delete their own notes; `delete` permission removes any note. */
export const DELETE = customerRoute("view", async ({ params, user }) => {
  const canDeleteAny = canAccessUser(user, "customers", "delete");
  if (!canDeleteAny && !canAccessUser(user, "customers", "create")) return json({ error: "Forbidden" }, { status: 403 });
  await deleteNote(params.id, params.noteId, user, canDeleteAny);
  return json({ ok: true });
});
