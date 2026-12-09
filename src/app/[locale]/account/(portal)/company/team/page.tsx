import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CompanyPageShell } from "@/components/account/company/CompanyPageShell";
import { TeamManager } from "@/components/account/company/TeamManager";
import { canManageTeam } from "@/lib/account/company.shared";
import { loadAccountCompany, loadTeam } from "@/lib/account/company.server";
import { requireCustomer } from "@/lib/account/dal.server";
import { redirect } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "account.team" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

export default async function AccountTeamPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { user, profile } = await requireCustomer(locale, `/${locale}/account/company/team`);
  const t = await getTranslations({ locale, namespace: "account.team" });
  const { membership } = await loadAccountCompany(user.id, profile);
  if (!membership) redirect({ href: "/account/company", locale });
  const { company, role } = membership!;
  if (company.accountType !== "company") {
    return (
      <CompanyPageShell title={t("title")} lead={t("lead")} showTeam={false}>
        <p className="rounded-xl bg-white p-4 text-sm text-oboya-blue-dark/80">{t("individualNotice")}</p>
      </CompanyPageShell>
    );
  }
  const { members, invites } = await loadTeam(await createClient(), user.id, company.id, role);
  return (
    <CompanyPageShell title={t("title")} lead={t("lead")} showTeam>
      <TeamManager members={members} invites={invites} role={role} canManage={canManageTeam(role)} />
    </CompanyPageShell>
  );
}
