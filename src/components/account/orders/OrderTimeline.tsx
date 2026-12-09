"use client";

import { useTranslations } from "next-intl";
import { useAccountFormat } from "@/components/account/use-account-format";
import type { OrderEvent } from "@/lib/account/types";
import { cn } from "@/lib/utils";

const KINDS = new Set([
  "submitted", "start_review", "quote_published", "request_revision", "accept", "decline", "cancel", "expire", "expired",
  "start_production", "ship", "deliver", "close",
]);

/** Vertical `<ol>` timeline; the newest event carries aria-current="step". Actor = display name, never an e-mail. */
export function OrderTimeline({ events }: { events: OrderEvent[] }) {
  const t = useTranslations("account.order.timeline");
  const { date } = useAccountFormat();
  const ordered = [...events].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const lastIndex = ordered.length - 1;
  return (
    <section aria-labelledby="order-timeline-title" className="rounded-2xl border border-border/60 bg-white p-4 shadow-[var(--shadow-card)] sm:p-5">
      <h2 id="order-timeline-title" className="text-base font-semibold text-oboya-blue-dark">{t("title")}</h2>
      <ol className="mt-4 space-y-0">
        {ordered.map((ev, i) => {
          const current = i === lastIndex;
          const kind = KINDS.has(ev.kind) ? ev.kind : "other";
          const version = typeof ev.meta.version === "number" ? ev.meta.version : Number(ev.meta.version) || 0;
          return (
            <li key={ev.id} aria-current={current ? "step" : undefined} className="relative flex gap-3 pb-5 last:pb-0">
              {i < lastIndex ? <span aria-hidden className="absolute top-5 left-[0.5625rem] h-[calc(100%-0.5rem)] w-px bg-border" /> : null}
              <span
                aria-hidden
                className={cn(
                  "relative mt-1 flex size-[1.1875rem] shrink-0 items-center justify-center rounded-full border-2 bg-white",
                  current ? "border-oboya-green" : "border-border"
                )}
              >
                <span className={cn("size-2 rounded-full", current ? "bg-oboya-green" : "bg-oboya-blue-dark/30")} />
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm", current ? "font-semibold text-oboya-blue-dark" : "font-medium text-oboya-blue-dark/80")}>
                  {t(`kinds.${kind}`, { version })}
                  {current ? <span className="sr-only"> · {t("current")}</span> : null}
                </p>
                <p className="mt-0.5 text-xs text-oboya-blue-dark/60">
                  <time dateTime={ev.createdAt}>{date(ev.createdAt, "long")}</time>
                  {ev.actorType === "system" ? ` · ${t("system")}` : ev.actorLabel ? ` · ${t("by", { name: ev.actorLabel })}` : ""}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
