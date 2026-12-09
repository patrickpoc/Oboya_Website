import { parseCompanyPatch } from "@/lib/cms/customers/validation";
import { getCustomerDetail, updateCompany } from "@/lib/cms/server/customers.server";
import { badRequest, customerRoute, json, readJson } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

/** Detail header + quick facts. The full tax id is never in this payload; see ./reveal. */
export const GET = customerRoute("view", async ({ params }) => {
  const { taxIdFull: _full, ...customer } = await getCustomerDetail(params.id);
  return json({ ok: true, customer });
});

export const PATCH = customerRoute("edit", async ({ params, request, user }) => {
  const current = await getCustomerDetail(params.id);
  const parsed = parseCompanyPatch(await readJson(request), {
    countryCode: current.countryCode,
    accountType: current.accountType,
  });
  if (!parsed.ok) return badRequest(parsed.error);
  await updateCompany(params.id, parsed.value, user);
  const { taxIdFull: _full, ...customer } = await getCustomerDetail(params.id);
  return json({ ok: true, customer });
});
