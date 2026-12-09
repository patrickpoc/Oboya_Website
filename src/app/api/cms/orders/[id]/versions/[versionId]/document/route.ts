import { getVersionDocumentUrl } from "@/lib/cms/server/orders.server";
import { customerRoute, json } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

/** Short-lived (60 s) signed URL to the quote PDF. */
export const GET = customerRoute("view", async ({ params }) =>
  json({ ok: true, url: await getVersionDocumentUrl(params.id, params.versionId) })
);
