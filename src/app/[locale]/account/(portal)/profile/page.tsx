import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PrivacySection } from "@/components/account/privacy/PrivacySection";
import { EmailChangeForm } from "@/components/account/profile/EmailChangeForm";
import { NotificationsForm } from "@/components/account/profile/NotificationsForm";
import { ProfileSetup } from "@/components/account/profile/ProfileSetup";
import { ProfileForm } from "@/components/account/profile/ProfileForm";
import { LEAD_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { Link } from "@/i18n/navigation";
import { getAccountAuthFlags } from "@/lib/account/authFlags.server";
import { requireCustomer } from "@/lib/account/dal.server";
import { safeAccountNext } from "@/lib/security/account-next";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ focus?: string | string[]; setup?: string | string[]; next?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "account.profile" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

export default async function AccountProfilePage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const focus = (Array.isArray(sp.focus) ? sp.focus[0] : sp.focus)?.slice(0, 30);
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const setup = first(sp.setup) === "1";
  const rawNext = first(sp.next);
  const next = safeAccountNext(rawNext, locale);
  const qs = new URLSearchParams();
  if (focus) qs.set("focus", focus);
  if (setup) qs.set("setup", "1");
  if (setup && rawNext) qs.set("next", rawNext);
  const { user, profile } = await requireCustomer(locale, `/${locale}/account/profile${qs.size ? `?${qs}` : ""}`);
  // Where "continue" goes: the page the customer came from, else the shop. Invitees have no company step.
  const cameFromPage = next !== `/${locale}/account`;
  const isInvite = /\/account\/invite\//.test(next);
  const t = await getTranslations({ locale, namespace: "account.profile" });
  const linkClass = "inline-flex min-h-11 items-center text-sm font-medium text-oboya-blue underline-offset-4 hover:underline";
  return (
    <div className="space-y-5">
      <header>
        <h1 className={`${TITLE_CLASS} text-oboya-blue-dark`}>{t("title")}</h1>
        <p className={`${LEAD_CLASS} mt-1 text-oboya-blue-dark/70`}>{t("lead")}</p>
      </header>
      {setup && (
        <ProfileSetup
          hasPassword={user.app_metadata?.has_password === true}
          passwordEnabled={getAccountAuthFlags().password}
          showCompany={!isInvite}
          continueHref={cameFromPage ? next : `/${locale}/shop`}
          continueIsShop={!cameFromPage}
        />
      )}
      <ProfileForm fullName={profile.fullName ?? ""} phone={profile.phoneE164 ?? ""} locale={profile.locale} countryCode={profile.countryCode} focus={focus} />
      <EmailChangeForm email={user.email ?? ""} />
      <NotificationsForm notifyMessages={profile.notifyMessages} marketingOptIn={profile.marketingOptIn} />
      <nav className="flex flex-col gap-1 sm:flex-row sm:gap-6">
        {getAccountAuthFlags().password && <Link href="/account/profile/security" className={linkClass}>{t("links.security")}</Link>}
      </nav>
      <PrivacySection locale={locale} userId={user.id} email={user.email ?? ""} />
    </div>
  );
}
