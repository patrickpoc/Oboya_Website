import { cronUnauthorized } from "@/lib/security/cron-auth";
import { NextResponse } from "next/server";
import { purgeFormSubmissionsOlderThan } from "@/lib/cms/server/forms.server";
import { purgeExpiredProducts } from "@/lib/cms/server/products.server";
import { FORM_RETENTION_DAYS } from "@/lib/security/privacy-notice";

export async function GET(request: Request) {
  const denied = cronUnauthorized(request);
  if (denied) return denied;

  try {
    const [formsRemoved, productsRemoved] = await Promise.all([
      purgeFormSubmissionsOlderThan(FORM_RETENTION_DAYS),
      purgeExpiredProducts({ asAdmin: true }),
    ]);
    return NextResponse.json({
      ok: true,
      formsRemoved,
      productsRemoved,
      // Backward-compatible alias
      removed: formsRemoved,
    });
  } catch (error) {
    console.error("Purge cron failed:", error);
    return NextResponse.json({ error: "Purge failed" }, { status: 500 });
  }
}
