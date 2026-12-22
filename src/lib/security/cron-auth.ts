import { NextResponse } from "next/server";
import { isValidBearer } from "@/lib/crm/bearer";

/** Returns a 401 response unless the request carries `Authorization: Bearer $CRON_SECRET` (constant-time). */
export function cronUnauthorized(request: Request): NextResponse | null {
  if (isValidBearer(request.headers.get("authorization"), process.env.CRON_SECRET)) return null;
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}
