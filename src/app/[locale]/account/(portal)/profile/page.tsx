import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { EmailChangeForm } from "@/components/account/profile/EmailChangeForm";
import { NotificationsForm } from "@/components/account/profile/NotificationsForm";
import { ProfileForm } from "@/components/account/profile/ProfileForm";
import { LEAD_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { Link } from "@/i18n/navigation";
import { getAccountAuthFlags } from "@/lib/account/authFlags.server";
import { requireCustomer } from "@/lib/account/dal.server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ focus?: string | string[] }> };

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
  const { user, profile } = await requireCustomer(locale, `/${locale}/account/profile${focus ? `?focus=${encodeURIComponent(focus)}` : ""}`);
  const t = await getTranslations({ locale, namespace: "account.profile" });
  const linkClass = "inline-flex min-h-11 items-center text-sm font-medium text-oboya-blue underline-offset-4 hover:underline";
  return (
    <div className="space-y-5">
      <header>
        <h1 className={`${TITLE_CLASS} text-oboya-blue-dark`}>{t("title")}</h1>
        <p className={`${LEAD_CLASS} mt-1 text-oboya-blue-dark/70`}>{t("lead")}</p>
      </header>
      <ProfileForm fullName={profile.fullName ?? ""} phone={profile.phoneE164 ?? ""} locale={profile.locale} countryCode={profile.countryCode} focus={focus} />
      <EmailChangeForm email={user.email ?? ""} />
      <NotificationsForm notifyMessages={profile.notifyMessages} marketingOptIn={profile.marketingOptIn} />
      <nav className="flex flex-col gap-1 sm:flex-row sm:gap-6">
        {getAccountAuthFlags().password && <Link href="/account/profile/security" className={linkClass}>{t("links.security")}</Link>}
        <Link href="/account/privacy" className={linkClass}>{t("links.privacy")}</Link>
      </nav>
    </div>
  );
}
