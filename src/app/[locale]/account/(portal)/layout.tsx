import { headers } from "next/headers";
import { AccountShell } from "@/components/account/AccountShell";
import { requireCustomer, resolveCustomer } from "@/lib/account/dal.server";
import { loadConsentState } from "@/lib/account/privacy.server";
import { isPrivacyOutdated } from "@/lib/account/privacy.shared";
import { safeAccountNext } from "@/lib/security/account-next";
import { PRIVACY_NOTICE_VERSION } from "@/lib/security/privacy-notice";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Authenticated account area (dashboard, orders, company, profile). Login lives outside this group. */
export default async function AccountPortalLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  // Real HTTP redirect for anonymous / staff / incomplete sessions (the layout sits above loading.tsx, so it is not streamed).
  await requireCustomer(locale, safeAccountNext((await headers()).get("x-account-pathname"), locale));
  const who = await resolveCustomer();
  let reconsent = false;
  if (who.status === "ok") {
    const state = await loadConsentState(await createClient(), who.user.id).catch(() => null);
    reconsent = !!state && isPrivacyOutdated(state.privacyVersion, PRIVACY_NOTICE_VERSION);
  }
  return <AccountShell reconsentVersion={reconsent ? PRIVACY_NOTICE_VERSION : undefined}>{children}</AccountShell>;
}
