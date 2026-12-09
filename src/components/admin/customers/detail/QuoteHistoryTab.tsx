"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ExternalLink } from "lucide-react";
import { ErrorState, ListSkeleton, StatusPill, type PillTone } from "@/components/admin/common";
import type { AdminLegacySubmission, AdminQuoteVersion } from "@/lib/cms/customers/types";
import { formatShopPrice } from "@/lib/shop/format-price";
import { cardClass, useCustomerSection, useFormatters } from "../shared";

const VERSION_TONE: Record<AdminQuoteVersion["status"], PillTone> = {
  published: "highlight",
  superseded: "muted",
  accepted: "success",
  declined: "danger",
  expired: "neutral",
  draft: "muted",
};

/** Published quote versions + legacy quote requests linked to the company's members (read-only). */
export function QuoteHistoryTab({ companyId }: { companyId: string }) {
  const t = useTranslations("admin.customers.detail.history");
  const tLeads = useTranslations("admin.leads.status");
  const tOrders = useTranslations("admin.customers.detail.orders");
  const { date } = useFormatters();
  const versions = useCustomerSection<{ versions: AdminQuoteVersion[] }>(`/api/cms/customers/${companyId}/orders`);
  const legacy = useCustomerSection<{ submissions: AdminLegacySubmission[] }>(`/api/cms/customers/${companyId}/history`);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{t("description")}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={`${cardClass} p-5`}>
          <h2 className="mb-3 text-sm font-semibold text-oboya-blue-dark">{t("versions")}</h2>
          {versions.loading ? (
            <ListSkeleton rows={3} />
          ) : versions.error || !versions.data ? (
            <ErrorState message={versions.error ?? undefined} onRetry={versions.reload} />
          ) : versions.data.versions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noVersions")}</p>
          ) : (
            <ol className="divide-y divide-border/60">
              {versions.data.versions.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                  <span className="font-mono text-xs text-oboya-blue-dark">{v.orderReference}</span>
                  <span className="font-semibold text-oboya-blue-dark">{tOrders("version", { version: v.version })}</span>
                  <StatusPill tone={VERSION_TONE[v.status]} size="xs">{t(`versionStatus.${v.status}`)}</StatusPill>
                  <span className="ml-auto text-xs tabular-nums text-oboya-blue-dark">
                    {v.total !== null ? formatShopPrice(v.total, v.currency) : tOrders("onRequest")}
                  </span>
                  <span className="w-full text-xs text-muted-foreground sm:w-auto">
                    {v.publishedAt ? date(v.publishedAt) : "—"}
                    {v.publishedByLabel ? ` · ${t("publishedBy", { name: v.publishedByLabel })}` : ""}
                    {v.validUntil ? ` · ${tOrders("validUntil", { date: date(v.validUntil) })}` : ""}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className={`${cardClass} p-5`}>
          <h2 className="mb-3 text-sm font-semibold text-oboya-blue-dark">{t("legacy")}</h2>
          {legacy.loading ? (
            <ListSkeleton rows={3} />
          ) : legacy.error || !legacy.data ? (
            <ErrorState message={legacy.error ?? undefined} onRetry={legacy.reload} />
          ) : legacy.data.submissions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noLegacy")}</p>
          ) : (
            <ul className="divide-y divide-border/60">
              {legacy.data.submissions.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                  <span className="font-mono text-xs text-oboya-blue-dark">{s.referenceId ?? s.id.slice(0, 8)}</span>
                  <StatusPill tone="neutral" size="xs">{tLeads(s.status as "new")}</StatusPill>
                  <span className="text-xs text-muted-foreground">{tOrders("items", { count: s.itemCount })}</span>
                  <span className="ml-auto text-xs tabular-nums text-oboya-blue-dark">
                    {s.total !== null ? formatShopPrice(s.total, s.currency) : tOrders("onRequest")}
                  </span>
                  <span className="text-xs text-muted-foreground">{date(s.createdAt)}</span>
                  <Link href={`/admin/forms/quotes/${s.id}`} aria-label={tOrders("openLead")} title={tOrders("openLead")} className="inline-flex size-8 items-center justify-center rounded-md text-oboya-blue-dark/60 hover:bg-oboya-soft-white hover:text-oboya-blue-light">
                    <ExternalLink className="size-4" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
