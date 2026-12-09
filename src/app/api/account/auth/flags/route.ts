import { NextResponse } from "next/server";
import { getAccountAuthFlags } from "@/lib/account/authFlags.server";

export const dynamic = "force-dynamic";

/** Public, non-secret login method flags for the client-side login dialog. */
export function GET() {
  return NextResponse.json(getAccountAuthFlags(), { headers: { "Cache-Control": "no-store" } });
}
