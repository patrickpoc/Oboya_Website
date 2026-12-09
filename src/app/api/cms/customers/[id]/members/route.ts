import { parseMemberPatch } from "@/lib/cms/customers/validation";
import { listMembers, patchMember } from "@/lib/cms/server/customers.server";
import { badRequest, customerRoute, json, readJson } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

export const GET = customerRoute("view", async ({ params }) => json({ ok: true, ...(await listMembers(params.id)) }));

/** Change a member's role or remove them; the database refuses to drop the last owner (409). */
export const PATCH = customerRoute("edit", async ({ params, request, user }) => {
  const parsed = parseMemberPatch(await readJson(request));
  if (!parsed.ok) return badRequest(parsed.error);
  await patchMember(params.id, parsed.value, user);
  return json({ ok: true, ...(await listMembers(params.id)) });
});
