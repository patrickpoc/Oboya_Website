import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { DeleteAccount } from "@/components/account/privacy/DeleteAccount";
import { ExportData } from "@/components/account/privacy/ExportData";
import { MarketingConsent } from "@/components/account/privacy/MarketingConsent";
import { CARD_CLASS } from "@/components/account/company/api";
import { LEAD_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { Link } from "@/i18n/navigation";
import { requireCustomer } from "@/lib/account/dal.server";
import { loadConsentState } from "@/lib/account/privacy.server";
import { PRIVACY_PROCESSORS, SUPABASE_DPA_URL } from "@/lib/account/privacy.shared";
import { readDpoEmail } from "@/lib/cms/server/settings.server";
import { PRIVACY_NOTICE_VERSION } from "@/lib/security/privacy-notice";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "account.privacy" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

export default async function AccountPrivacyPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { user } = await requireCustomer(locale, `/${locale}/account/privacy`);
  const t = await getTranslations({ locale, namespace: "account.privacy" });
  const f = await getFormatter({ locale });
  const [consent, dpoEmail] = await Promise.all([
    loadConsentState(await createClient(), user.id),
    readDpoEmail().catch(() => ""),
  ]);
  const h2 = "text-base font-semibold text-oboya-blue-dark";
  const p = "text-sm text-oboya-blue-dark/80";
  return (
    <div className="space-y-5">
      <header>
        <h1 className={`${TITLE_CLASS} text-oboya-blue-dark`}>{t("title")}</h1>
        <p className={`${LEAD_CLASS} mt-1 text-oboya-blue-dark/70`}>{t("lead")}</p>
      </header>

      <section className={`${CARD_CLASS} space-y-3`} aria-labelledby="priv-hosting">
        <h2 id="priv-hosting" className={h2}>{t("hosting.title")}</h2>
        <p className={p}>{t("hosting.body")}</p>
        <p className="flex flex-col gap-1 text-sm sm:flex-row sm:gap-6">
          <a href={SUPABASE_DPA_URL} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-medium text-oboya-blue underline underline-offset-4">{t("hosting.dpa")}</a>
          <Link href="/privacy" className="inline-flex min-h-11 items-center font-medium text-oboya-blue underline underline-offset-4">{t("policyLink")}</Link>
        </p>
        <h3 className="pt-1 text-sm font-semibold text-oboya-blue-dark">{t("processors.title")}</h3>
        <ul className="space-y-1 text-sm text-oboya-blue-dark/80">
          {PRIVACY_PROCESSORS.map((x) => (
            <li key={x.id}><span className="font-medium text-oboya-blue-dark">{x.name}</span>: {t(`processors.${x.id}`)}</li>
          ))}
        </ul>
        <p className="text-xs text-oboya-blue-dark/60">{t("version", { version: PRIVACY_NOTICE_VERSION })}</p>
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
      <DeleteAccount email={user.email ?? ""} />
    </div>
  );
}
