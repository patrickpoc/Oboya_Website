"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowUpRight } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { buttonVariants } from "@/components/ui/button";
import { CountryFlag } from "@/components/ui/country-flag";
import { EntityAvatar, ErrorState, ListSkeleton } from "@/components/admin/common";
import type { AdminCustomerDetail, AdminCustomerRow } from "@/lib/cms/customers/types";
import { detailHref } from "./CustomerTable";
import { CustomerStatusPill, useCustomerSection, useFormatters } from "./shared";
import { NeedsActionList } from "./detail/NeedsActionList";

type Props = { row: AdminCustomerRow | null; onClose: () => void };

/** Right-hand preview sheet (desktop) with quick facts and pending items; full page via link or Enter. */
export function CustomerPreview({ row, onClose }: Props) {
  const t = useTranslations("admin.customers");
  const tType = useTranslations("admin.customers.type");
  const { relative, date } = useFormatters();
  const detail = useCustomerSection<{ customer: AdminCustomerDetail }>(row ? `/api/cms/customers/${row.id}` : null);
  const customer = detail.data?.customer ?? null;

  return (
    <Sheet open={Boolean(row)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        {row ? (
          <>
            <SheetHeader className="border-b border-border/60 p-5">
              <div className="flex items-start gap-3 pr-8">
                <EntityAvatar name={row.legalName} size="lg" />
                <div className="min-w-0">
                  <SheetTitle className="truncate text-base text-oboya-blue-dark">{row.legalName}</SheetTitle>
                  <SheetDescription className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                    <CountryFlag code={row.countryCode} className="h-3 w-4 rounded-[2px]" />
                    {row.countryCode} · {tType(row.accountType)}
                    {row.taxIdMasked ? <span className="font-mono">· {row.taxIdMasked}</span> : null}
                  </SheetDescription>
                  <div className="mt-2">
                    <CustomerStatusPill row={row} />
                  </div>
                </div>
              </div>
            </SheetHeader>
            <div className="space-y-5 p-5">
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <Fact label={t("preview.members")} value={row.memberCount} />
                <Fact label={t("preview.openOrders")} value={row.openOrderCount} highlight={row.openOrderCount > 0} />
                <Fact label={t("preview.orders")} value={row.orderCount} />
                <Fact label={t("preview.lastActivity")} value={relative(row.lastActivityAt)} />
                <Fact label={t("preview.created")} value={date(row.createdAt)} />
                {customer?.ownerName ? <Fact label={t("preview.owner")} value={customer.ownerName} /> : null}
              </dl>
              {detail.loading ? (
                <ListSkeleton rows={2} />
              ) : detail.error ? (
                <ErrorState message={detail.error} onRetry={detail.reload} />
              ) : customer ? (
                <NeedsActionList items={customer.needsAction} />
              ) : null}
              <Link
                href={detailHref(row.id)}
                className={buttonVariants({ className: "w-full gap-1.5 rounded-full bg-oboya-blue text-white hover:bg-oboya-blue/90" })}
              >
                {t("preview.openFull")} <ArrowUpRight className="size-4" />
              </Link>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function Fact({ label, value, highlight }: { label: string; value: React.ReactNode; highlight?: boolean }) {
  return (
    <div className="rounded-lg bg-oboya-soft-white/70 px-3 py-2">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className={highlight ? "font-semibold text-oboya-orange" : "font-medium text-oboya-blue-dark"}>{value}</dd>
    </div>
  );
}
