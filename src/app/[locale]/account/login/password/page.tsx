import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PasswordForm } from "@/components/account/auth/PasswordForm";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { getAccountAuthFlags } from "@/lib/account/authFlags.server";
import { resolveCustomer } from "@/lib/account/dal.server";
import { safeAccountNext } from "@/lib/security/account-next";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ next?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "account.password" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

export default async function AccountPasswordLoginPage({ params, searchParams }: Props) {
  if (!getAccountAuthFlags().password) notFound();
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const next = safeAccountNext(Array.isArray(sp.next) ? sp.next[0] : sp.next, locale);
  if ((await resolveCustomer()).status === "ok") redirect(next);
  return (
    <SiteLayout>
      <section className="bg-oboya-soft-white px-4 py-8 sm:py-14">
        <PasswordForm next={next} />
      </section>
    </SiteLayout>
  );
}
