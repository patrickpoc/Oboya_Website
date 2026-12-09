"use client";

import { useTranslations } from "next-intl";
import { ListSkeleton } from "@/components/admin/common";
import type { AdminCustomerDetail, AdminCustomerNote, AdminCustomerOrder } from "@/lib/cms/customers/types";
import { formatShopPrice } from "@/lib/shop/format-price";
import type { DetailTab } from "../CustomerDetail";
import { OrderStatusPill, cardClass, useCustomerSection, useFormatters } from "../shared";
import { NeedsActionList } from "./NeedsActionList";

type Props = { customer: AdminCustomerDetail; onNavigate: (tab: DetailTab) => void };

const TAB_FOR_ACTION: Record<AdminCustomerDetail["needsAction"][number]["kind"], DetailTab> = {
  blocked: "company",
  incomplete: "company",
  staffAction: "orders",
  unreadMessages: "messages",
};

export function OverviewTab({ customer, onNavigate }: Props) {
  const t = useTranslations("admin.customers.detail");
  const { relative } = useFormatters();
  const orders = useCustomerSection<{ orders: AdminCustomerOrder[] }>(`/api/cms/customers/${customer.id}/orders`);
  const notes = useCustomerSection<{ notes: AdminCustomerNote[] }>(`/api/cms/customers/${customer.id}/notes`);

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <section className={`${cardClass} p-5 lg:col-span-1`}>
        <h2 className="mb-3 text-sm font-semibold text-oboya-blue-dark">{t("needsAction.title")}</h2>
        <NeedsActionList items={customer.needsAction} onSelect={(kind) => onNavigate(TAB_FOR_ACTION[kind])} />
      </section>

      <section className={`${cardClass} p-5 lg:col-span-2`}>
        <header className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-oboya-blue-dark">{t("overview.recentOrders")}</h2>
          <button type="button" className="text-xs font-medium text-oboya-blue-light hover:underline" onClick={() => onNavigate("orders")}>
            {t("overview.viewAll")}
          </button>
        </header>
        {orders.loading ? (
          <ListSkeleton rows={3} />
        ) : !orders.data || orders.data.orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("orders.empty")}</p>
        ) : (
          <ul className="divide-y divide-border/60">
            {orders.data.orders.slice(0, 5).map((order) => (
              <li key={order.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="font-mono text-xs text-oboya-blue-dark">{order.reference}</span>
                <OrderStatusPill status={order.status} />
                <span className="text-xs text-muted-foreground">{t("orders.items", { count: order.itemCount })}</span>
                <span className="ml-auto text-xs text-muted-foreground">
                  {order.total !== null ? formatShopPrice(order.total, order.currency) : t("orders.onRequest")} · {relative(order.updatedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={`${cardClass} p-5 lg:col-span-3`}>
        <header className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-oboya-blue-dark">{t("overview.recentNotes")}</h2>
          <button type="button" className="text-xs font-medium text-oboya-blue-light hover:underline" onClick={() => onNavigate("notes")}>
            {t("overview.viewAll")}
          </button>
        </header>
        {notes.loading ? (
          <ListSkeleton rows={2} />
        ) : !notes.data || notes.data.notes.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("notes.empty")}</p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-3">
            {notes.data.notes.slice(0, 3).map((note) => (
              <li key={note.id} className="rounded-xl bg-oboya-yellow-light/20 p-3 text-sm text-oboya-blue-dark">
                <p className="line-clamp-4 whitespace-pre-wrap">{note.body}</p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {note.authorLabel ?? "—"} · {relative(note.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
