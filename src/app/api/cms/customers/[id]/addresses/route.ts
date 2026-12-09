import { parseAddressInput } from "@/lib/cms/customers/validation";
import { getCustomerDetail, listAddresses, saveAddress } from "@/lib/cms/server/customers.server";
import { badRequest, customerRoute, json, readJson } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

export const GET = customerRoute("view", async ({ params }) => json({ ok: true, addresses: await listAddresses(params.id) }));

/** Create an address validated against the company's country rule. */
export const POST = customerRoute("edit", async ({ params, request, user }) => {
  const company = await getCustomerDetail(params.id);
  const parsed = parseAddressInput(await readJson(request), company.countryCode);
  if (!parsed.ok) return badRequest(parsed.error);
  const address = await saveAddress(params.id, parsed.value, user);
  return json({ ok: true, address }, { status: 201 });
});
