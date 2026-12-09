import { listOrders } from "@/lib/cms/server/customers.server";
import { customerRoute, json } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

/** Orders/RFQs plus published quote versions for the company. */
export const GET = customerRoute("view", async ({ params }) => json({ ok: true, ...(await listOrders(params.id)) }));
