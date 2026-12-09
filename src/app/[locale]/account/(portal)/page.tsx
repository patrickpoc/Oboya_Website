import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ActionNeeded } from "@/components/account/dashboard/ActionNeeded";
import { CompletenessBanner } from "@/components/account/dashboard/CompletenessBanner";
import { QuickLinks } from "@/components/account/dashboard/QuickLinks";
import { OrderCard } from "@/components/account/orders/OrderCard";
import { buttonVariants } from "@/components/ui/button";
import { LEAD_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { loadCheckoutSnapshot } from "@/lib/account/checkout.server";
import { requireCustomer } from "@/lib/account/dal.server";
import { listOrders } from "@/lib/account/orders.server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "account.dashboard" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

export default async function AccountDashboardPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { user, profile } = await requireCustomer(locale, `/${locale}/account`);
  const t = await getTranslations({ locale, namespace: "account.dashboard" });
  const [snapshot, orders] = await Promise.all([loadCheckoutSnapshot(user.id, profile), listOrders({ limit: 20 }).catch(() => [])]);
  const firstName = profile.fullName?.trim().split(/\s+/)[0] ?? "";
  const recent = orders.slice(0, 4);

  return (
    <div className="space-y-5">
      <header>
        <h1 className={`${TITLE_CLASS} text-oboya-blue-dark`}>{firstName ? t("title", { name: firstName }) : t("titleNoName")}</h1>
        <p className={`${LEAD_CLASS} mt-1 text-oboya-blue-dark/70`}>{t("lead")}</p>
      </header>
      {!snapshot.completeness.complete ? <CompletenessBanner missing={snapshot.completeness.missing} countryCode={profile.countryCode} /> : null}
      <ActionNeeded orders={orders} />
      <section aria-labelledby="recent-title">
        <div className="flex items-center justify-between gap-3">
          <h2 id="recent-title" className="text-base font-semibold text-oboya-blue-dark">{t("recentTitle")}</h2>
          {orders.length ? <Link href="/account/orders" className="inline-flex h-11 items-center text-sm font-medium text-oboya-blue hover:underline">{t("seeAll")} →</Link> : null}
        </div>
        {recent.length ? (
          <ul className="mt-3 space-y-3">{recent.map((o) => <OrderCard key={o.id} order={o} compact />)}</ul>
        ) : (
          <div className="mt-3 rounded-2xl border border-dashed border-border bg-white p-6 text-center">
            <p className="font-semibold text-oboya-blue-dark">{t("noOrdersTitle")}</p>
            <p className="mt-1 text-sm text-oboya-blue-dark/70">{t("noOrdersBody")}</p>
            <Link href="/shop" className={buttonVariants({ className: "mt-4 h-11 rounded-full bg-oboya-blue px-5 text-white hover:bg-oboya-blue-dark" })}>{t("goShop")}</Link>
          </div>
        )}
      </section>
      <QuickLinks />
    </div>
  );
}
