import { listAssignees } from "@/lib/cms/server/orders.server";
import { customerRoute, json } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

export const GET = customerRoute("view", async () => json({ ok: true, users: await listAssignees() }));
