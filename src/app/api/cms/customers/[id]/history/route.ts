import { listLegacySubmissions } from "@/lib/cms/server/customers.server";
import { customerRoute, json } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

/** Legacy quote submissions linked to the company's members (read-only projection). */
export const GET = customerRoute("view", async ({ params }) => json({ ok: true, submissions: await listLegacySubmissions(params.id) }));
