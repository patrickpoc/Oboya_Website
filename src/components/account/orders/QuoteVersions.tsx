"use client";

import { Download, FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import { useAccountFormat } from "@/components/account/use-account-format";
import type { QuoteVersion } from "@/lib/account/types";
import { cn } from "@/lib/utils";

/** Published quote versions, newest first. PDFs open through the server (short-lived signed URL). */
export function QuoteVersions({ orderId, versions, currentVersion }: { orderId: string; versions: QuoteVersion[]; currentVersion: number }) {
  const t = useTranslations("account.order.versions");
  const { date, money } = useAccountFormat();
  return (
    <section aria-labelledby="order-versions-title" className="rounded-2xl border border-border/60 bg-white p-4 shadow-[var(--shadow-card)] sm:p-5">
      <h2 id="order-versions-title" className="text-base font-semibold text-oboya-blue-dark">{t("title")}</h2>
      {versions.length === 0 ? (
        <p className="mt-3 text-sm text-oboya-blue-dark/70">{t("empty")}</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {versions.map((v) => {
            const current = v.version === currentVersion;
            return (
              <li key={v.id} className={cn("rounded-xl border p-3 sm:p-4", current ? "border-oboya-blue/40 bg-oboya-blue/5" : "border-border/60")}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-oboya-blue-dark">
                    <FileText className="size-4 text-oboya-blue" aria-hidden />
                    {t("version", { version: v.version })}
                  </span>
                  <span className="rounded-full bg-oboya-blue-dark/10 px-2 py-0.5 text-xs font-semibold text-oboya-blue-dark">{t(`status.${v.status}`)}</span>
                  {current ? <span className="rounded-full bg-oboya-blue px-2 py-0.5 text-xs font-semibold text-white">{t("current")}</span> : null}
                </div>
                <p className="mt-1.5 text-xs text-oboya-blue-dark/60">
                  {t("publishedBy", { date: date(v.publishedAt), name: v.publishedByLabel ?? "none" })}
                  {v.validUntil ? ` · ${t("validUntil", { date: date(v.validUntil) })}` : ""}
                  {v.lines.length ? ` · ${t("lines", { count: v.lines.length })}` : ""}
                </p>
                {v.lines.length ? (
                  <ul aria-label={t("linesLabel")} className="mt-3 divide-y divide-border/50 rounded-lg border border-border/50 text-sm">
                    {v.lines.map((l, i) => (
                      <li key={`${l.sku ?? l.name ?? "line"}-${i}`} className="flex items-start justify-between gap-3 px-3 py-2">
                        <span className="min-w-0">
                          <span className="block break-words font-medium text-oboya-blue-dark">{l.name ?? l.sku}</span>
                          {l.name && l.sku ? <span className="block font-mono text-xs text-oboya-blue-dark/60">{l.sku}</span> : null}
                          <span className="block text-xs text-oboya-blue-dark/70">
                            {t("lineSummary", { quantity: l.quantity ?? 1, unit: l.unitPrice != null ? money(l.unitPrice, v.currency) : t("onRequest") })}
                          </span>
                        </span>
                        <span className="shrink-0 font-semibold text-oboya-blue-dark">{l.total != null ? money(l.total, v.currency) : t("onRequest")}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {v.total !== null ? (
                  <p className="mt-2 text-sm text-oboya-blue-dark">
                    <span className="text-oboya-blue-dark/70">{t("total")}: </span>
                    <span className="font-semibold">{money(v.total, v.currency)}</span>
                  </p>
                ) : null}
                {v.customerNote ? (
                  <p className="mt-2 rounded-lg bg-oboya-soft-white p-3 text-sm whitespace-pre-wrap text-oboya-blue-dark/80">
                    <span className="block text-xs font-semibold text-oboya-blue-dark/60">{t("note")}</span>
                    {v.customerNote}
                  </p>
                ) : null}
                <div className="mt-3">
                  {v.hasDocument ? (
                    <a
                      href={`/api/account/orders/${orderId}/documents/${v.id}`}
                      target="_blank"
                      rel="noopener"
                      className="inline-flex h-11 items-center gap-2 rounded-full border border-oboya-blue px-4 text-sm font-medium text-oboya-blue hover:bg-oboya-blue/5 focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none"
                    >
                      <Download className="size-4" aria-hidden />
                      {t("download")}
                    </a>
                  ) : (
                    <span className="text-xs text-oboya-blue-dark/50">{t("noDocument")}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
