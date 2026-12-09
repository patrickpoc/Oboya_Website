import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CompanyCreateForm } from "@/components/account/company/CompanyCreateForm";
import { CompanyForm } from "@/components/account/company/CompanyForm";
import { CompanyPageShell } from "@/components/account/company/CompanyPageShell";
import { canEditCompany } from "@/lib/account/company.shared";
import { loadAccountCompany } from "@/lib/account/company.server";
import { requireCustomer } from "@/lib/account/dal.server";
import { safeAccountNext } from "@/lib/security/account-next";
import { redirect } from "@/i18n/navigation";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ focus?: string | string[]; next?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "account.company" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

const PROFILE_FOCUS = ["fullName", "phone", "country"];

export default async function AccountCompanyPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const focus = (Array.isArray(sp.focus) ? sp.focus[0] : sp.focus)?.slice(0, 60);
  const rawNext = Array.isArray(sp.next) ? sp.next[0] : sp.next;
  // Only /checkout is a meaningful "come back" target here; safeAccountNext keeps it same-origin.
  const backTo = rawNext ? safeAccountNext(rawNext, locale) : undefined;
  const qs = new URLSearchParams();
  if (focus) qs.set("focus", focus);
  if (rawNext) qs.set("next", rawNext);
  const { user, profile } = await requireCustomer(locale, `/${locale}/account/company${qs.size ? `?${qs}` : ""}`);
  // Fields that live elsewhere: personal data on the profile, the billing address on the address book.
  if (focus && PROFILE_FOCUS.includes(focus)) redirect({ href: { pathname: "/account/profile", query: { focus } }, locale });
  if (focus === "billingAddress") redirect({ href: { pathname: "/account/company/addresses", query: { focus, ...(rawNext ? { next: rawNext } : {}) } }, locale });

  const t = await getTranslations({ locale, namespace: "account.company" });
  const { membership } = await loadAccountCompany(user.id, profile);
  if (!membership) {
    return (
      <CompanyPageShell title={t("title")} lead={t("lead")} showTeam={false}>
        <CompanyCreateForm countryCode={profile.countryCode} fullName={profile.fullName ?? ""} phone={profile.phoneE164 ?? ""} />
      </CompanyPageShell>
    );
  }
  const { company, role } = membership;
  const individual = company.accountType === "individual";
  return (
    <CompanyPageShell title={individual ? t("titleIndividual") : t("title")} lead={t("lead")} showTeam={!individual}>
      <CompanyForm company={company} canEdit={canEditCompany(role)} focus={focus} backTo={backTo} />
    </CompanyPageShell>
  );
}
