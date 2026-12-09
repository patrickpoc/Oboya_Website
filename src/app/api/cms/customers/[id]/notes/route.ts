import { parseNoteBody } from "@/lib/cms/customers/validation";
import { addNote, listNotes } from "@/lib/cms/server/customers.server";
import { badRequest, customerRoute, json, readJson } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

export const GET = customerRoute("view", async ({ params, user }) => json({ ok: true, notes: await listNotes(params.id, user.id) }));

/** Internal note (never visible to the customer). Plan 7.1: editors may create. */
export const POST = customerRoute("create", async ({ params, request, user }) => {
  const parsed = parseNoteBody(await readJson(request));
  if (!parsed.ok) return badRequest(parsed.error);
  const note = await addNote(params.id, parsed.value, user);
  return json({ ok: true, note }, { status: 201 });
});
