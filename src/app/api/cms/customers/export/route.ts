import { NextResponse } from "next/server";
import { customersToCsv } from "@/lib/cms/customers/csv";
import { parseCustomerListQuery } from "@/lib/cms/customers/list-query";
import { listCustomers } from "@/lib/cms/server/customers.server";
import { customerRoute, json } from "@/lib/cms/server/customers-route.server";
import { addAuditLogDurable } from "@/lib/cms/server/audit-logs.server";
import { checkInMemoryRateLimit } from "@/lib/security/rate-limit";
import { noStoreHeaders } from "@/lib/security/http-cache";

export const dynamic = "force-dynamic";

const EXPORT_LIMIT = { max: 3, windowMs: 24 * 60 * 60 * 1000 };
const MAX_ROWS = 5000;

/** Masked CSV of the current filter (S11: 3/day per user, S17: no e-mails/phones/full tax ids). */
export const GET = customerRoute("edit", async ({ request, user }) => {
  const limited = checkInMemoryRateLimit(`customers-export:${user.id}`, EXPORT_LIMIT);
  if (!limited.ok) {
    return json({ error: "Export limit reached (3 per day)" }, { status: 429, headers: { "Retry-After": String(limited.retryAfterSeconds) } });
  }
  const query = parseCustomerListQuery(new URL(request.url).searchParams);
  const rows = [];
  for (let page = 1; rows.length < MAX_ROWS; page += 1) {
    const { items, total } = await listCustomers({ ...query, page, limit: 100 });
    rows.push(...items);
    if (items.length === 0 || rows.length >= total) break;
  }
  try {
    await addAuditLogDurable({
      userId: user.id,
      userName: user.name,
      action: "customers.export",
      module: "customers",
      details: `${rows.length} rows (masked)`,
    });
  } catch {
    // Audit is best-effort.
  }
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(customersToCsv(rows), {
    headers: {
      ...noStoreHeaders,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="customers-${stamp}.csv"`,
    },
  });
});
