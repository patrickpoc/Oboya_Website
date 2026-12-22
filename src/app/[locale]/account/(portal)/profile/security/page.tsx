import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SecurityForm } from "@/components/account/auth/SecurityForm";
import { BODY_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { getAccountAuthFlags } from "@/lib/account/authFlags.server";
import { requireCustomer } from "@/lib/account/dal.server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "account.password" });
  return { title: t("securityMetaTitle"), robots: { index: false, follow: false } };
}

export default async function AccountSecurityPage({ params }: Props) {
  if (!getAccountAuthFlags().password) notFound();
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await requireCustomer(locale, `/${locale}/account/profile/security`);
  const t = await getTranslations({ locale, namespace: "account.security" });
  return (
    <div className="mx-auto w-full max-w-md space-y-4 rounded-2xl border border-border/60 bg-white p-5 shadow-[var(--shadow-card)] sm:p-8">
      <h1 className={`${TITLE_CLASS} text-oboya-blue-dark`}>{t("passwordTitle")}</h1>
      <p className={`${BODY_CLASS} text-oboya-blue-dark/80`}>{t("passwordLead")}</p>
      <SecurityForm hasPassword={me.user.app_metadata?.has_password === true} />
    </div>
  );
}
