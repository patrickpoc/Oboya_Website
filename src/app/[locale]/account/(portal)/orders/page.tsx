import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { HistoryList } from "@/components/account/history/HistoryList";
import { OrderCard } from "@/components/account/orders/OrderCard";
import { OrdersFilters } from "@/components/account/orders/OrdersFilters";
import { buttonVariants } from "@/components/ui/button";
import { LEAD_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { requireCustomer } from "@/lib/account/dal.server";
import { listHistory } from "@/lib/account/history.server";
import { listOrders } from "@/lib/account/orders.server";
import { isOrderListFilter, normalizeOrderSearch } from "@/lib/account/orders.shared";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type SP = { tab?: string | string[]; filter?: string | string[]; q?: string | string[] };
type Props = { params: Promise<{ locale: string }>; searchParams: Promise<SP> };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "account.orders" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

const TAB_CLASS = "inline-flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-semibold whitespace-nowrap focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none";

export default async function AccountOrdersPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const tab = first(sp.tab) === "history" ? "history" : "orders";
  const rawFilter = first(sp.filter);
  const filter = isOrderListFilter(rawFilter) ? rawFilter : "all";
  const q = normalizeOrderSearch(first(sp.q));
  const qs = new URLSearchParams({ ...(tab === "history" ? { tab } : {}), ...(filter !== "all" ? { filter } : {}), ...(q ? { q } : {}) }).toString();
  await requireCustomer(locale, `/${locale}/account/orders${qs ? `?${qs}` : ""}`);
  const t = await getTranslations({ locale, namespace: "account.orders" });
  const tHistory = await getTranslations({ locale, namespace: "account.history" });

  const [orders, history] = await Promise.all([
    tab === "orders" ? listOrders({ filter, q }).catch(() => null) : Promise.resolve([]),
    tab === "history" ? listHistory().catch(() => []) : Promise.resolve([]),
  ]);
  const filtered = filter !== "all" || q !== "";

  return (
    <div className="space-y-4">
      <header>
        <h1 className={`${TITLE_CLASS} text-oboya-blue-dark`}>{t("title")}</h1>
        <p className={`${LEAD_CLASS} mt-1 text-oboya-blue-dark/70`}>{t("lead")}</p>
      </header>
      <nav aria-label={t("title")} className="inline-flex max-w-full gap-1 rounded-full bg-white p-1 shadow-[var(--shadow-card)]">
        <Link aria-current={tab === "orders" ? "page" : undefined} href={{ pathname: "/account/orders" }} className={cn(TAB_CLASS, tab === "orders" ? "bg-oboya-blue text-white" : "text-oboya-blue-dark hover:bg-oboya-soft-white")}>
          {t("tabs.orders")}
        </Link>
        <Link aria-current={tab === "history" ? "page" : undefined} href={{ pathname: "/account/orders", query: { tab: "history" } }} className={cn(TAB_CLASS, tab === "history" ? "bg-oboya-blue text-white" : "text-oboya-blue-dark hover:bg-oboya-soft-white")}>
          {tHistory("title")}
        </Link>
      </nav>

      {tab === "history" ? (
        <div><HistoryList entries={history} /></div>
      ) : (
        <div className="space-y-4">
          <OrdersFilters filter={filter} q={q} />
          {orders === null ? (
            <p role="alert" className="rounded-2xl border border-oboya-orange/40 bg-oboya-orange/5 p-4 text-sm text-oboya-blue-dark">{t("loadError")}</p>
          ) : orders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-white p-8 text-center">
              <p className="font-semibold text-oboya-blue-dark">{filtered ? t("empty.filtered") : t("empty.title")}</p>
              {!filtered ? <p className="mt-1 text-sm text-oboya-blue-dark/70">{t("empty.body")}</p> : null}
              <Link
                href={filtered ? { pathname: "/account/orders" } : "/shop"}
                className={buttonVariants({ variant: filtered ? "outline" : "default", className: cn("mt-4 h-11 rounded-full px-5", !filtered && "bg-oboya-blue text-white hover:bg-oboya-blue-dark") })}
              >
                {filtered ? t("empty.clearFilters") : t("empty.cta")}
              </Link>
            </div>
          ) : (
            <>
              <p className="text-sm text-oboya-blue-dark/70" aria-live="polite">{t("count", { count: orders.length })}</p>
              <ul className="space-y-3">{orders.map((o) => <OrderCard key={o.id} order={o} />)}</ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
