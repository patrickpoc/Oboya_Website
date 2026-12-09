import { accountJson } from "@/lib/account/api.server";
import { readDpoEmail } from "@/lib/cms/server/settings.server";

export const dynamic = "force-dynamic";

/** Public: data-protection officer contact only. No personal data. */
export async function GET() {
  const dpoEmail = await readDpoEmail().catch(() => "");
  return accountJson({ dpoEmail });
}
