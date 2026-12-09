import { parseAddressInput } from "@/lib/cms/customers/validation";
import { deleteAddress, getCustomerDetail, saveAddress } from "@/lib/cms/server/customers.server";
import { badRequest, customerRoute, json, readJson } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

export const PATCH = customerRoute("edit", async ({ params, request, user }) => {
  const company = await getCustomerDetail(params.id);
  const parsed = parseAddressInput(await readJson(request), company.countryCode);
  if (!parsed.ok) return badRequest(parsed.error);
  const address = await saveAddress(params.id, parsed.value, user, params.addressId);
  return json({ ok: true, address });
});

export const DELETE = customerRoute("edit", async ({ params, user }) => {
  await deleteAddress(params.id, params.addressId, user);
  return json({ ok: true });
});
