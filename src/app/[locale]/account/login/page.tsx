import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LoginFlow } from "@/components/account/auth/LoginFlow";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { getAccountAuthFlags } from "@/lib/account/authFlags.server";
import { resolveCustomer } from "@/lib/account/dal.server";
import { safeAccountNext } from "@/lib/security/account-next";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string | string[]; error?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "account" });
  return { title: t("metaTitle"), description: t("metaDescription"), robots: { index: false, follow: false } };
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AccountLoginPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const next = safeAccountNext(first(sp.next), locale);
  const staffError = first(sp.error) === "staff_account";

  if (!staffError && (await resolveCustomer()).status === "ok") redirect(next);

  return (
    <SiteLayout>
      <section className="bg-oboya-soft-white px-4 py-8 sm:py-14">
        <LoginFlow next={next} initialStaffError={staffError} flags={getAccountAuthFlags()} />
      </section>
    </SiteLayout>
  );
}
