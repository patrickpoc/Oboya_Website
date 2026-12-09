import { listActivity } from "@/lib/cms/server/customers.server";
import { customerRoute, json } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

/** Customer audit log + CMS audit log + e-mails sent (template/status only, no body). */
export const GET = customerRoute("view", async ({ params }) => json({ ok: true, items: await listActivity(params.id) }));
