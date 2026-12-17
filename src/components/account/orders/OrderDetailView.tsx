"use client";

import { ArrowLeft } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { MessageThread } from "@/components/account/orders/MessageThread";
import { NextActionCard } from "@/components/account/orders/NextActionCard";
import { OrderStatusBadge } from "@/components/account/orders/OrderStatusBadge";
import { PaymentCard } from "@/components/account/orders/PaymentCard";
import { OrderTimeline } from "@/components/account/orders/OrderTimeline";
import { QuoteVersions } from "@/components/account/orders/QuoteVersions";
import { useAccountFormat } from "@/components/account/use-account-format";
import { TITLE_CLASS } from "@/components/ui/typography";
import { useAccountSummary } from "@/hooks/useAccountSummary";
import { availableActions } from "@/lib/account/order-lifecycle";
import type { OrderDetail, OrderMessage, OrderStatus } from "@/lib/account/types";

/** Client orchestrator for the order page: local state for messages/status, server refresh after mutations. */
export function OrderDetailView({ initial }: { initial: OrderDetail }) {
  const t = useTranslations("account.order");
  const tOrders = useTranslations("account.orders");
  const { date, money } = useAccountFormat();
  const router = useRouter();
  const { refresh } = useAccountSummary();
  const [order, setOrder] = useState(initial);

  const onTransition = useCallback((status: OrderStatus) => {
    setOrder((o) => ({ ...o, status }));
    void refresh();
    router.refresh();
  }, [refresh, router]);
  const onPosted = useCallback((m: OrderMessage) => setOrder((o) => ({ ...o, messages: [...o.messages, m] })), []);
  const onRead = useCallback(() => {
    const now = new Date().toISOString();
    setOrder((o) => ({ ...o, unreadMessages: 0, messages: o.messages.map((m) => (m.authorType === "staff" && !m.readByCustomerAt ? { ...m, readByCustomerAt: now } : m)) }));
    void refresh();
  }, [refresh]);

  const hasBar = order.canAct && (availableActions("customer", order.status).length > 0 || ["closed", "declined", "expired", "cancelled", "accepted", "delivered"].includes(order.status));

  return (
    <div className="space-y-4 pb-24 md:pb-0">
      <Link href="/account/orders" className="inline-flex h-11 items-center gap-1.5 text-sm font-medium text-oboya-blue hover:underline">
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-wide text-oboya-blue-dark/60 uppercase">{t("reference")}</p>
          <h1 className={`${TITLE_CLASS} font-mono text-oboya-blue-dark`}>{order.reference}</h1>
          <p className="mt-1 text-sm text-oboya-blue-dark/70">
            {t("sentOn", { date: date(order.createdAt) })}
            {order.assigneeName ? ` · ${t("contact", { name: order.assigneeName })}` : ""}
          </p>
        </div>
        <OrderStatusBadge status={order.status} className="h-8 text-sm" />
      </header>

      <NextActionCard order={order} onTransition={onTransition} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="space-y-4">
          <PaymentCard order={order} />
          <QuoteVersions orderId={order.id} versions={order.versions} currentVersion={order.currentQuoteVersion} />
          <section aria-labelledby="order-items-title" className="rounded-2xl border border-border/60 bg-white p-4 shadow-[var(--shadow-card)] sm:p-5">
            <h2 id="order-items-title" className="text-base font-semibold text-oboya-blue-dark">{t("itemsTitle", { count: order.items.length })}</h2>
            <ul className="mt-3 divide-y divide-border/60">
              {order.items.map((it) => (
                <li key={it.id} className="flex items-center gap-3 py-3">
                  <div className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-oboya-soft-white">
                    {it.image ? <Image src={it.image} alt="" fill sizes="48px" className="object-cover" unoptimized /> : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-oboya-blue-dark">{it.name}</p>
                    <p className="text-xs text-oboya-blue-dark/60">{t("sku", { sku: it.sku })} · {t("qty")} {it.quantity}{it.unit ? ` ${it.unit}` : ""}</p>
                  </div>
                  <p className="shrink-0 text-right text-sm text-oboya-blue-dark">
                    {it.unitPrice !== null ? money(it.unitPrice, it.currency ?? order.currency) : <span className="text-xs text-oboya-blue-dark/60">{t("pricePending")}</span>}
                  </p>
                </li>
              ))}
            </ul>
            {order.notes ? (
              <div className="mt-3 rounded-lg bg-oboya-soft-white p-3 text-sm whitespace-pre-wrap text-oboya-blue-dark/80">
                <p className="text-xs font-semibold text-oboya-blue-dark/60">{t("notesTitle")}</p>
                {order.notes}
              </div>
            ) : null}
          </section>
          <MessageThread orderId={order.id} messages={order.messages} canWrite={order.canAct} closed={order.status === "closed"} onPosted={onPosted} onRead={onRead} />
        </div>
        <OrderTimeline events={order.events} />
      </div>

      {hasBar ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border/60 bg-white/95 p-3 pr-[4.75rem] pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(1,32,63,0.08)] backdrop-blur-md md:hidden">
          <p className="sr-only">{tOrders("view")}</p>
          <NextActionCard order={order} onTransition={onTransition} barOnly />
        </div>
      ) : null}
    </div>
  );
}
