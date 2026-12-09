import { accountJson } from "@/lib/account/api.server";
import { DATA_HOSTING, PRIVACY_PROCESSORS, SUPABASE_DPA_URL } from "@/lib/account/privacy.shared";
import { readDpoEmail } from "@/lib/cms/server/settings.server";
import { PRIVACY_NOTICE_VERSION } from "@/lib/security/privacy-notice";

export const dynamic = "force-dynamic";

/** Public: data-protection officer contact, current notice version and where data lives. No personal data. */
export async function GET() {
  const dpoEmail = await readDpoEmail().catch(() => "");
  return accountJson({
    dpoEmail,
    privacyVersion: PRIVACY_NOTICE_VERSION,
    hosting: DATA_HOSTING,
    dpaUrl: SUPABASE_DPA_URL,
    processors: PRIVACY_PROCESSORS.map((p) => p.name),
  });
}
