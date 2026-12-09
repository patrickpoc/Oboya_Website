import { revealTaxId } from "@/lib/cms/server/customers.server";
import { customerRoute, json } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

/** Returns the full tax id once, for staff with edit access; every reveal is audited (S17/S21). */
export const POST = customerRoute("edit", async ({ params, user }) => {
  const taxId = await revealTaxId(params.id, user);
  return json({ ok: true, taxId });
});
