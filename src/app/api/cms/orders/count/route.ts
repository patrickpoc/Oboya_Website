import { countOrdersNeedingAction } from "@/lib/cms/server/orders.server";
import { customerRoute, json } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

/** Dashboard card: orders waiting for staff action. */
export const GET = customerRoute("view", async () => json({ ok: true, action: await countOrdersNeedingAction() }));
