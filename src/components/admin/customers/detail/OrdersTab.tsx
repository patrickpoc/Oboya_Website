"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { AlertCircle, ExternalLink, FileText, Package } from "lucide-react";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/admin/common";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AdminCustomerOrder, AdminQuoteVersion } from "@/lib/cms/customers/types";
import { formatShopPrice } from "@/lib/shop/format-price";
import { OrderStatusPill, cardClass, useCustomerSection, useFormatters } from "../shared";

export function OrdersTab({ companyId }: { companyId: string }) {
  const t = useTranslations("admin.customers.detail.orders");
  const { date, relative } = useFormatters();
  const section = useCustomerSection<{ orders: AdminCustomerOrder[]; versions: AdminQuoteVersion[] }>(`/api/cms/customers/${companyId}/orders`);

  if (section.loading) return <TableSkeleton columns={5} rows={4} />;
  if (section.error || !section.data) return <ErrorState message={section.error ?? undefined} onRetry={section.reload} />;
  const { orders } = section.data;
  if (orders.length === 0) return <EmptyState icon={Package} title={t("empty")} />;

  const total = (o: AdminCustomerOrder) => (o.total !== null ? formatShopPrice(o.total, o.currency) : t("onRequest"));

  return (
    <>
      <ul className="space-y-2 md:hidden">
        {orders.map((o) => (
          <li key={o.id} className="rounded-xl border border-border/60 bg-white p-4 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-medium text-oboya-blue-dark">{o.reference}</span>
              <OrderStatusPill status={o.status} />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {t("items", { count: o.itemCount })} · {total(o)} · {o.assigneeName ?? t("unassigned")}
            </p>
            <div className="mt-2 flex items-center justify-between text-xs">
              <span className="text-muted-foreground">{relative(o.updatedAt)}</span>
              <Link href={`/admin/orders/${o.id}`} className="font-medium text-oboya-blue-light">{t("openOrder")}</Link>
            </div>
          </li>
        ))}
      </ul>

      <div className={`${cardClass} hidden overflow-x-auto md:block`}>
        <Table className="text-sm">
          <TableHeader className="bg-oboya-soft-white/60">
            <TableRow>
              <TableHead className="text-[11px] uppercase tracking-wide">{t("reference")}</TableHead>
              <TableHead className="text-[11px] uppercase tracking-wide">{t("status")}</TableHead>
              <TableHead className="text-[11px] uppercase tracking-wide">{t("assignee")}</TableHead>
              <TableHead className="text-[11px] uppercase tracking-wide">{t("total")}</TableHead>
              <TableHead className="text-[11px] uppercase tracking-wide">{t("version", { version: "" }).trim()}</TableHead>
              <TableHead className="w-28" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.map((o) => (
              <TableRow key={o.id} className="hover:bg-oboya-soft-white/50">
                <TableCell className="py-2">
                  <p className="font-mono text-xs font-medium text-oboya-blue-dark">{o.reference}</p>
                  <p className="text-xs text-muted-foreground">
                    {t("items", { count: o.itemCount })} · {date(o.createdAt)}
                  </p>
                </TableCell>
                <TableCell className="py-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <OrderStatusPill status={o.status} />
                    {o.needsStaffAction ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-oboya-orange">
                        <AlertCircle className="size-3" /> {t("needsAction")}
                      </span>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell className="py-2 text-xs">{o.assigneeName ?? <span className="text-muted-foreground">{t("unassigned")}</span>}</TableCell>
                <TableCell className="py-2 text-xs tabular-nums">{total(o)}</TableCell>
                <TableCell className="py-2 text-xs">
                  {o.currentQuoteVersion > 0 ? (
                    <>
                      <span className="font-medium">{t("version", { version: o.currentQuoteVersion })}</span>
                      {o.quoteValidUntil ? <span className="block text-muted-foreground">{t("validUntil", { date: date(o.quoteValidUntil) })}</span> : null}
                    </>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="py-1 pr-2">
                  <div className="flex justify-end gap-0.5">
                    {o.submissionId ? (
                      <Link href={`/admin/forms/quotes/${o.submissionId}`} title={t("openLead")} aria-label={t("openLead")} className="inline-flex size-8 items-center justify-center rounded-md text-oboya-blue-dark/60 hover:bg-oboya-soft-white">
                        <FileText className="size-4" />
                      </Link>
                    ) : null}
                    <Link href={`/admin/orders/${o.id}`} title={t("openOrder")} aria-label={t("openOrder")} className="inline-flex size-8 items-center justify-center rounded-md text-oboya-blue-dark/60 hover:bg-oboya-soft-white hover:text-oboya-blue-light">
                      <ExternalLink className="size-4" />
                    </Link>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
