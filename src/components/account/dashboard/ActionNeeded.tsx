"use client";

import { CheckCircle2, FileText, MessageSquare } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useAccountFormat } from "@/components/account/use-account-format";
import type { OrderSummary } from "@/lib/account/types";

/** Strip of things waiting on the customer: quotes to review and unread messages. */
export function ActionNeeded({ orders }: { orders: OrderSummary[] }) {
  const t = useTranslations("account.dashboard");
  const { date } = useAccountFormat();
  const rows = orders.filter((o) => o.status === "quoted" || o.unreadMessages > 0);
  if (rows.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-2xl border border-oboya-green/30 bg-oboya-green/5 p-4 text-sm text-oboya-blue-dark">
        <CheckCircle2 className="size-5 shrink-0 text-oboya-green" aria-hidden />
        {t("allClear")}
      </p>
    );
  }
  return (
    <section aria-labelledby="action-needed-title" className="rounded-2xl border border-oboya-orange/40 bg-white p-4 shadow-[var(--shadow-card)] sm:p-5">
      <h2 id="action-needed-title" className="text-base font-semibold text-oboya-blue-dark">{t("actionTitle")}</h2>
      <ul className="mt-3 divide-y divide-border/60">
        {rows.map((o) => {
          const quote = o.status === "quoted";
          return (
            <li key={o.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              {quote ? <FileText className="size-5 shrink-0 text-oboya-orange" aria-hidden /> : <MessageSquare className="size-5 shrink-0 text-oboya-orange" aria-hidden />}
              <p className="min-w-0 flex-1 text-sm text-oboya-blue-dark">
                {quote
                  ? t("actionQuote", { reference: o.reference, validUntil: o.quoteValidUntil ? date(o.quoteValidUntil) : "none" })
                  : t("actionMessages", { count: o.unreadMessages, reference: o.reference })}
              </p>
              <Link
                href={`/account/orders/${o.id}`}
                className="inline-flex h-11 shrink-0 items-center rounded-full bg-oboya-blue px-4 text-sm font-semibold text-white hover:bg-oboya-blue-dark focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none"
              >
                {quote ? t("review") : t("read")}
                <span className="sr-only"> {o.reference}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
