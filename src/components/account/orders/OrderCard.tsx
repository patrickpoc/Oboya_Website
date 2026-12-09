"use client";

import { ChevronRight, MessageSquare } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { OrderStatusBadge } from "@/components/account/orders/OrderStatusBadge";
import { useAccountFormat } from "@/components/account/use-account-format";
import type { OrderSummary } from "@/lib/account/types";
import { cn } from "@/lib/utils";

/** One request as a tappable card (the whole card is the link; 44 px+ targets). */
export function OrderCard({ order, compact = false }: { order: OrderSummary; compact?: boolean }) {
  const t = useTranslations("account.orders");
  const { date } = useAccountFormat();
  const highlight = order.status === "quoted";
  return (
    <li className="min-w-0">
      <Link
        href={`/account/orders/${order.id}`}
        aria-label={`${order.reference} · ${t("items", { count: order.itemCount })}`}
        className={cn(
          "group flex min-h-[4.5rem] items-center gap-3 rounded-2xl border bg-white p-4 shadow-[var(--shadow-card)] transition-colors hover:border-oboya-green/50 focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none",
          highlight ? "border-oboya-orange/50" : "border-border/60"
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="font-mono text-sm font-semibold tracking-wide text-oboya-blue-dark">{order.reference}</span>
            <OrderStatusBadge status={order.status} />
            {order.unreadMessages > 0 ? (
              <span className="inline-flex h-7 items-center gap-1 rounded-full bg-oboya-orange/10 px-2 text-xs font-semibold text-oboya-orange">
                <MessageSquare className="size-3.5" aria-hidden />
                {t("unread", { count: order.unreadMessages })}
              </span>
            ) : null}
          </div>
          <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-oboya-blue-dark/70">
            <span>{t("items", { count: order.itemCount })}</span>
            <span>{t("sent", { date: date(order.createdAt) })}</span>
            {!compact && order.status === "quoted" && order.quoteValidUntil ? (
              <span className="font-medium text-oboya-orange">{t("validUntil", { date: date(order.quoteValidUntil) })}</span>
            ) : null}
            {!compact && order.currentQuoteVersion > 0 && order.status !== "quoted" ? (
              <span>{t("quoteVersion", { version: order.currentQuoteVersion })}</span>
            ) : null}
          </p>
        </div>
        <ChevronRight className="size-5 shrink-0 text-oboya-blue-dark/40 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
    </li>
  );
}
