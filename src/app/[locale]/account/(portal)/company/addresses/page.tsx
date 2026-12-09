import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AddressBook } from "@/components/account/company/AddressBook";
import { CompanyPageShell } from "@/components/account/company/CompanyPageShell";
import { canEditAddresses } from "@/lib/account/company.shared";
import { loadAccountCompany } from "@/lib/account/company.server";
import { requireCustomer } from "@/lib/account/dal.server";
import { safeAccountNext } from "@/lib/security/account-next";
import { redirect } from "@/i18n/navigation";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ focus?: string | string[]; next?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "account.addresses" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

export default async function AccountAddressesPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const focus = Array.isArray(sp.focus) ? sp.focus[0] : sp.focus;
  const rawNext = Array.isArray(sp.next) ? sp.next[0] : sp.next;
  const backTo = rawNext ? safeAccountNext(rawNext, locale) : undefined;
  const { user, profile } = await requireCustomer(locale, `/${locale}/account/company/addresses${rawNext ? `?next=${encodeURIComponent(rawNext)}` : ""}`);
  const t = await getTranslations({ locale, namespace: "account.addresses" });
  const { membership, addresses } = await loadAccountCompany(user.id, profile);
  if (!membership) redirect({ href: "/account/company", locale });
  const { company, role } = membership!;
  const country = new Intl.DisplayNames([locale], { type: "region" }).of(company.countryCode) ?? company.countryCode;
  const needsBilling = !addresses.some((a) => a.kind !== "shipping");
  return (
    <CompanyPageShell title={t("title")} lead={t("lead", { country })} showTeam={company.accountType === "company"}>
      {needsBilling && <p className="rounded-xl border border-oboya-orange/40 bg-oboya-orange/5 p-3 text-sm text-oboya-blue-dark">{t("billingNeeded")}</p>}
      <AddressBook addresses={addresses} countryCode={company.countryCode} canEdit={canEditAddresses(role)} openNew={focus === "billingAddress"} backTo={backTo} />
    </CompanyPageShell>
  );
}
