import { getFormatter, getTranslations } from "next-intl/server";
import { DeleteAccount } from "@/components/account/privacy/DeleteAccount";
import { ExportData } from "@/components/account/privacy/ExportData";
import { MarketingConsent } from "@/components/account/privacy/MarketingConsent";
import { PrivacyDetails } from "@/components/account/privacy/PrivacyDetails";
import { CARD_CLASS } from "@/components/account/company/api";
import { Link } from "@/i18n/navigation";
import { loadConsentState } from "@/lib/account/privacy.server";
import { readDpoEmail } from "@/lib/cms/server/settings.server";
import { createClient } from "@/lib/supabase/server";

/** Collapsed "Privacy & data" block at the bottom of the profile page (LGPD/GDPR functions). */
export async function PrivacySection({ locale, userId, email }: { locale: string; userId: string; email: string }) {
  const t = await getTranslations({ locale, namespace: "account.privacy" });
  const f = await getFormatter({ locale });
  const [consent, dpoEmail] = await Promise.all([
    loadConsentState(await createClient(), userId),
    readDpoEmail().catch(() => ""),
  ]);
  const h2 = "text-base font-semibold text-oboya-blue-dark";
  const p = "text-sm text-oboya-blue-dark/80";
  return (
    <PrivacyDetails summary={t("summary")} hint={t("lead")}>

      <section className={`${CARD_CLASS} space-y-2`}>
        <p className={p}>{t("overview")}</p>
        <Link href="/privacy" className="inline-flex min-h-11 items-center text-sm font-medium text-oboya-blue underline underline-offset-4">{t("policyLink")}</Link>
      </section>

      <MarketingConsent
        granted={consent.marketing.granted}
        since={consent.marketing.at ? f.dateTime(new Date(consent.marketing.at), { dateStyle: "medium" }) : null}
        version={consent.marketing.version}
      />

      <section className={`${CARD_CLASS} space-y-2`} aria-labelledby="priv-dpo">
        <h2 id="priv-dpo" className={h2}>{t("dpo.title")}</h2>
        <p className={p}>{t("dpo.body")}</p>
        {dpoEmail && <a href={`mailto:${dpoEmail}`} className="inline-flex min-h-11 items-center text-sm font-medium break-all text-oboya-blue underline underline-offset-4">{dpoEmail}</a>}
      </section>

      <ExportData />
      <DeleteAccount email={email} />
    </PrivacyDetails>
  );
}
