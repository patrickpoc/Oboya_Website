"use client";

import { CreditCard, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useAccountFormat } from "@/components/account/use-account-format";
import { PaymentTestDialog } from "@/components/checkout/PaymentTestDialog";
import { useRetryPayment } from "@/components/checkout/useRetryPayment";
import { Button } from "@/components/ui/button";
import { latestAttempt, methodKind, paymentAction, paymentReference } from "@/lib/account/payment";
import type { OrderDetail } from "@/lib/account/types";

const KNOWN_STATES = ["none", "pending", "paid", "failed", "expired", "cancelled", "refunded", "partially_refunded", "charged_back", "in_mediation"];

/**
 * Payment block of an order: status, method, amount, paid-at and attempt reference. Never shows fees or net amounts.
 * Retry posts the order id to the same endpoint the checkout uses; the server re-validates the frozen order lines.
 */
export function PaymentCard({ order }: { order: OrderDetail }) {
  const t = useTranslations("account.order.payment");
  const { date, money } = useAccountFormat();
  const payment = order.payment;
  const { busy, error, testOpen, closeTest, retry, confirm } = useRetryPayment(order.id, payment?.currency ?? order.currency);
  if (!payment) return null;

  const last = latestAttempt(payment.attempts);
  const kind = methodKind(last);
  const action = paymentAction(order.status, payment.attempts);
  const state = KNOWN_STATES.includes(payment.status) ? payment.status : "none";
  const currency = payment.currency ?? order.currency;

  const rows: [string, string][] = [
    [t("status"), t(`states.${state}`)],
    ...(kind ? [[t("method"), t(`methods.${kind}`)] as [string, string]] : []),
    ...(payment.amount !== null ? [[t("amount"), money(payment.amount, currency)] as [string, string]] : []),
    ...(payment.paidAt ? [[t("paidAt"), date(payment.paidAt, "long")] as [string, string]] : []),
    ...(last ? [[t("reference"), paymentReference(last.id)] as [string, string]] : []),
  ];

  return (
    <section aria-labelledby="order-payment-title" className="rounded-2xl border border-border/60 bg-white p-4 shadow-[var(--shadow-card)] sm:p-5">
      <h2 id="order-payment-title" className="flex items-center gap-2 text-base font-semibold text-oboya-blue-dark">
        <CreditCard className="size-4 text-oboya-blue" aria-hidden />
        {t("title")}
      </h2>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-oboya-blue-dark/60">{label}</dt>
            <dd className="text-right font-medium text-oboya-blue-dark">{value}</dd>
          </div>
        ))}
      </dl>
      {action.kind !== "none" ? (
        <div className="mt-4 space-y-2">
          <p className="text-sm text-oboya-blue-dark/80">{action.kind === "retry" ? t("retryHint") : t("pendingHint")}</p>
          {action.kind === "retry" ? (
            <Button type="button" onClick={() => void retry()} disabled={busy} className="h-11 w-full rounded-full bg-oboya-green px-5 text-oboya-blue-dark hover:bg-oboya-green-light sm:w-auto">
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              {busy ? t("working") : last ? t("retry") : t("payNow")}
            </Button>
          ) : (
            <Link
              href={`/checkout/return/${action.attemptId}`}
              className="inline-flex h-11 items-center rounded-full bg-oboya-blue px-5 text-sm font-semibold text-white hover:bg-oboya-blue-dark focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none"
            >
              {t("view")}
            </Link>
          )}
          <p role="alert" className="text-sm text-oboya-orange empty:hidden">{error ? t(`errors.${error}`) : null}</p>
        </div>
      ) : null}
      <PaymentTestDialog open={testOpen} onCancel={closeTest} onConfirm={() => void confirm()} />
    </section>
  );
}
