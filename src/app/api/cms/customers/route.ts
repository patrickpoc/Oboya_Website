import { parseCustomerListQuery } from "@/lib/cms/customers/list-query";
import { listCustomers } from "@/lib/cms/server/customers.server";
import { customerRoute, json } from "@/lib/cms/server/customers-route.server";

export const dynamic = "force-dynamic";

/** Paginated, filtered customer list; tax ids are masked server-side. */
export const GET = customerRoute("view", async ({ request }) => {
  const query = parseCustomerListQuery(new URL(request.url).searchParams);
  const result = await listCustomers(query);
  return json({ ok: true, ...result, page: query.page, limit: query.limit });
});
