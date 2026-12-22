"use client";

import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { LoginDialog } from "@/components/account/auth/LoginDialog";
import { isRetryable, pollDelayMs, returnView, type ReturnView } from "@/components/checkout/payment-ui";
import { buttonVariants } from "@/components/ui/button";
import { PaymentTestDialog } from "@/components/checkout/PaymentTestDialog";
import { useRetryPayment } from "@/components/checkout/useRetryPayment";
import { isAllowedMpRedirectUrl } from "@/lib/shop/payments/mercadopago-map";
import { Container } from "@/components/ui/container";
import { TITLE_CLASS } from "@/components/ui/typography";
import { useShop } from "@/contexts/ShopContext";
import { Link } from "@/i18n/navigation";
import { formatShopPrice } from "@/lib/shop/format-price";
import { cn } from "@/lib/utils";

type Attempt = {
  orderId: string;
  reference: string;
  status: string;
  amount: number;
  currency: string;
  paymentType: string | null;
  redirectUrl: string | null;
};
type Load = { kind: "loading" } | { kind: "signedOut" } | { kind: "forbidden" } | { kind: "error" } | { kind: "notFound" } | { kind: "ok"; attempt: Attempt };

const BACKOFF_MS = [2000, 4000, 8000, 8000, 8000];
const BTN = "h-auto min-h-11 rounded-full px-6 py-2";
// AA contrast: white on oboya-blue, oboya-blue-dark on oboya-orange.
const BTN_BLUE = "bg-oboya-blue text-white hover:bg-oboya-blue/90";
const BTN_ORANGE = "bg-oboya-orange text-oboya-blue-dark hover:bg-oboya-orange/90";

/** Shows the payment state stored in the database; whatever the gateway put in the URL is ignored. */
export function CheckoutReturn({ attemptId }: { attemptId: string }) {
  const t = useTranslations("checkout.return");
  const locale = useLocale();
  const { clearCart } = useShop();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [slow, setSlow] = useState(false);
  const polls = useRef(0);
  const cleared = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const failures = useRef(0);
  const errTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const loaded = useRef(false);
  const selfRef = useRef<() => Promise<void>>(async () => {});

  const fetchAttempt = useCallback(async () => {
    clearTimeout(errTimer.current);
    try {
      const res = await fetch(`/api/shop/payments/attempts/${encodeURIComponent(attemptId)}`, { cache: "no-store", credentials: "same-origin" });
      if (res.status === 401) return setLoad({ kind: "signedOut" });
      if (res.status === 403) return setLoad({ kind: "forbidden" });
      if (res.status === 404) return setLoad({ kind: "notFound" });
      if (!res.ok) throw new Error("bad_status");
      const attempt = (await res.json()) as Attempt;
      failures.current = 0;
      loaded.current = true;
      setLoad({ kind: "ok", attempt });
    } catch {
      // Transient failure: back off and retry; before the first success give up after a few tries.
      const delay = BACKOFF_MS[Math.min(failures.current, BACKOFF_MS.length - 1)];
      failures.current += 1;
      if (!loaded.current && failures.current > BACKOFF_MS.length) return setLoad({ kind: "error" });
      errTimer.current = setTimeout(() => void selfRef.current(), delay);
    }
  }, [attemptId]);

  useEffect(() => {
    selfRef.current = fetchAttempt;
  }, [fetchAttempt]);

  useEffect(() => {
    const first = setTimeout(() => void fetchAttempt(), 0);
    const slowTimer = setTimeout(() => setSlow(true), 60_000);
    return () => {
      clearTimeout(first);
      clearTimeout(slowTimer);
      clearTimeout(errTimer.current);
    };
  }, [fetchAttempt]);

  const view: ReturnView | null = load.kind === "ok" ? returnView(load.attempt.status) : null;

  useEffect(() => {
    if (!view) return;
    const delay = pollDelayMs(view, polls.current * 2000);
    if (delay === null) return;
    timer.current = setTimeout(() => {
      polls.current += 1;
      void fetchAttempt();
    }, delay);
    return () => clearTimeout(timer.current);
  }, [view, load, fetchAttempt]);

  // The cart is only emptied once the payment is confirmed.
  useEffect(() => {
    if (view === "approved" && !cleared.current) {
      cleared.current = true;
      clearCart();
    }
  }, [view, clearCart]);

  const attempt = load.kind === "ok" ? load.attempt : null;
  const pay = useRetryPayment(attempt?.orderId, attempt?.currency);
  const key = view && view !== "processing" ? view : null;
  const Icon = view === "approved" ? CheckCircle2 : view === "pending" ? Clock : key ? XCircle : Loader2;
  const tone = view === "approved" ? "text-oboya-green" : view === "pending" ? "text-oboya-blue" : key ? "text-oboya-orange" : "text-oboya-blue";
  const pendingBody = view === "pending" ? (attempt?.paymentType === "bank_transfer" ? "pending.pix" : attempt?.paymentType === "ticket" ? "pending.boleto" : "pending.body") : null;

  return (
    <div className="bg-oboya-soft-white">
      <Container size="wide" className="py-10 md:py-16">
        <section
          className="mx-auto max-w-xl rounded-2xl border border-border/60 bg-white p-6 text-center shadow-[var(--shadow-card)] sm:p-8"
          aria-live="polite"
          aria-busy={load.kind === "loading" || view === "processing"}
        >
          {load.kind === "signedOut" ? (
            <>
              <h1 className={cn(TITLE_CLASS, "text-oboya-blue-dark")}>{t("title")}</h1>
              <p className="mt-3 text-oboya-blue-dark/75">{t("signIn")}</p>
              <LoginDialog open onClose={() => void fetchAttempt()} next={`/${locale}/checkout/return/${attemptId}`} />
            </>
          ) : load.kind === "forbidden" ? (
            <>
              <h1 className={cn(TITLE_CLASS, "text-oboya-blue-dark")}>{t("title")}</h1>
              <p className="mt-3 text-oboya-blue-dark/75">{t("forbidden")}</p>
              <Link href="/account/orders" className={buttonVariants({ className: cn(BTN, BTN_BLUE, "mt-6") })}>
                {t("orders")}
              </Link>
            </>
          ) : load.kind === "error" ? (
            <>
              <h1 className={cn(TITLE_CLASS, "text-oboya-blue-dark")}>{t("title")}</h1>
              <p className="mt-3 text-oboya-blue-dark/75" role="alert">{t("loadError")}</p>
              <button
                type="button"
                onClick={() => {
                  failures.current = 0;
                  setLoad({ kind: "loading" });
                  void fetchAttempt();
                }}
                className={buttonVariants({ className: cn(BTN, BTN_BLUE, "mt-6") })}
              >
                {t("reload")}
              </button>
            </>
          ) : load.kind === "notFound" ? (
            <>
              <h1 className={cn(TITLE_CLASS, "text-oboya-blue-dark")}>{t("title")}</h1>
              <p className="mt-3 text-oboya-blue-dark/75">{t("notFound")}</p>
              <Link href="/account/orders" className={buttonVariants({ className: cn(BTN, BTN_BLUE, "mt-6") })}>
                {t("orders")}
              </Link>
            </>
          ) : (
            <>
              <Icon className={cn("mx-auto size-12", tone, !key && "animate-spin motion-reduce:animate-none")} aria-hidden />
              <h1 className={cn(TITLE_CLASS, "mt-4 text-oboya-blue-dark")}>{key ? t(`${key}.title`) : t("title")}</h1>
              {attempt ? (
                <p className="mt-2 text-sm text-oboya-blue-dark/75">
                  {t("reference", { reference: attempt.reference })} · {t("total", { total: formatShopPrice(attempt.amount, attempt.currency) })}
                </p>
              ) : null}
              <p className="mt-4 text-oboya-blue-dark/80">
                {key ? t((pendingBody ?? `${key}.body`) as never) : slow && view === "processing" ? t("processingSlow") : t("processing")}
              </p>
              {attempt && (view === "approved" || view === "refunded" || view === "disputed") ? (
                <Link href={`/account/orders/${attempt.orderId}`} className={buttonVariants({ className: cn(BTN, BTN_BLUE, "mt-6") })}>
                  {view === "approved" ? t("approved.cta") : view === "disputed" ? t("disputed.cta") : t("refunded.cta")}
                </Link>
              ) : null}
              {attempt && view === "processing" && slow ? (
                <Link href="/account/orders" className={buttonVariants({ className: cn(BTN, BTN_BLUE, "mt-6") })}>
                  {t("orders")}
                </Link>
              ) : null}
              {attempt?.status === "redirected" && attempt.redirectUrl && isAllowedMpRedirectUrl(attempt.redirectUrl) ? (
                <a href={attempt.redirectUrl} className={buttonVariants({ className: cn(BTN, BTN_ORANGE, "mt-6") })}>
                  {t("continue")}
                </a>
              ) : null}
              {attempt && view === "pending" && attempt.redirectUrl && isAllowedMpRedirectUrl(attempt.redirectUrl) ? (
                <a href={attempt.redirectUrl} className={buttonVariants({ className: cn(BTN, BTN_ORANGE, "mt-6") })}>
                  {t("pending.cta")}
                </a>
              ) : null}
              {view && isRetryable(view) ? (
                <>
                  <button type="button" onClick={() => void pay.retry()} disabled={pay.busy} className={buttonVariants({ className: cn(BTN, BTN_ORANGE, "mt-6") })}>
                    {t(view === "failed" ? "failed.retry" : "expired.retry")}
                  </button>
                  {pay.error ? (
                    <p className="mt-3 text-sm text-oboya-orange" role="alert">
                      {t("retryFailed")}
                    </p>
                  ) : null}
                </>
              ) : null}
            </>
          )}
        </section>
      </Container>
      <PaymentTestDialog open={pay.testOpen} onCancel={pay.closeTest} onConfirm={() => void pay.confirm()} />
    </div>
  );
}
