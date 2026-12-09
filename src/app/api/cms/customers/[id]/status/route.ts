import { parseStatusAction } from "@/lib/cms/customers/validation";
import { getCustomerDetail, setCompanyStatus } from "@/lib/cms/server/customers.server";
import { badRequest, customerRoute, json, readJson } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

/** Block / unblock a customer account (audited). */
export const POST = customerRoute("edit", async ({ params, request, user }) => {
  const parsed = parseStatusAction(await readJson(request));
  if (!parsed.ok) return badRequest(parsed.error);
  await setCompanyStatus(params.id, parsed.value, user);
  const { taxIdFull: _full, ...customer } = await getCustomerDetail(params.id);
  return json({ ok: true, customer });
});
