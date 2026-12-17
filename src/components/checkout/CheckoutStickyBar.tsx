"use client";

import { useEffect, useState, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { useCookieConsentVisible, useShopActionBarVar } from "@/lib/shop/use-bottom-overlays";
import { cn } from "@/lib/utils";

export const CHECKOUT_FORM_ID = "checkout-rfq-form";
const BAR_HEIGHT = 64;

/**
 * Mobile-only submit bar (hidden from `lg`). Shows while the in-page submit button is
 * scrolled out of view and the cookie banner is closed; publishes its height so the
 * shop FAB steps aside. Submits the checkout form through the `form` attribute.
 */
export function CheckoutStickyBar({
  anchorRef,
  total,
  totalLabel,
  disabled,
  submitting,
  itemCount,
  pay,
}: {
  anchorRef: RefObject<HTMLElement | null>;
  /** Formatted total, or null for quote-only carts (the item count is shown instead). */
  total: string | null;
  totalLabel: string;
  itemCount: number;
  disabled: boolean;
  submitting: boolean;
  /** Online payment, only when eligible. */
  pay?: { onPay: () => void; paying: boolean; pending?: boolean; label: string; payingLabel: string; testBadge?: string | null } | null;
}) {
  const t = useTranslations("checkout");
  const consentVisible = useCookieConsentVisible();
  const [anchorVisible, setAnchorVisible] = useState(true);

  useEffect(() => {
    const el = anchorRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setAnchorVisible(entry.isIntersecting), {
      rootMargin: "0px 0px -8px 0px",
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [anchorRef]);

  const show = !consentVisible && !anchorVisible;
  useShopActionBarVar(BAR_HEIGHT, show);

  return (
    <div
      role="region"
      aria-label={t("summaryTitle")}
      aria-hidden={!show}
      className={cn(
        "fixed inset-x-0 bottom-0 z-30 border-t border-border/70 bg-white pb-[env(safe-area-inset-bottom)] transition-transform duration-200 lg:hidden",
        show ? "translate-y-0" : "pointer-events-none translate-y-full"
      )}
    >
      <div className="flex h-16 items-center gap-3 px-[var(--container-padding)]">
        <div className="min-w-0 flex-1">
          {total ? (
            <>
              <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-oboya-blue-dark/55">
                {totalLabel}
              </p>
              <p className="truncate text-lg font-semibold leading-tight text-oboya-blue">{total}</p>
            </>
          ) : (
            <p className="truncate text-sm font-semibold text-oboya-blue-dark">{t("itemCount", { count: itemCount })}</p>
          )}
        </div>
        {pay ? (
          <button
            type="button"
            onClick={pay.onPay}
            disabled={pay.paying || pay.pending || submitting}
            tabIndex={show ? 0 : -1}
            className={buttonVariants({
              className:
                "h-auto min-h-11 max-w-[40%] shrink-0 rounded-full bg-oboya-orange px-3 py-1.5 text-sm leading-tight whitespace-normal text-oboya-blue-dark hover:bg-oboya-orange/90",
            })}
          >
            {pay.paying ? pay.payingLabel : pay.label}
            {pay.testBadge && !pay.paying ? <span className="block text-xs font-semibold uppercase">{pay.testBadge}</span> : null}
          </button>
        ) : null}
        <button
          type="submit"
          form={CHECKOUT_FORM_ID}
          disabled={disabled || submitting}
          tabIndex={show ? 0 : -1}
          className={buttonVariants({
            className:
              "h-auto min-h-11 shrink-0 rounded-full bg-oboya-blue py-1.5 text-sm leading-tight whitespace-normal text-white hover:bg-oboya-blue/90 " +
              (pay ? "max-w-[34%] px-3" : "max-w-[45%] px-4"),
          })}
        >
          {submitting ? t("submitting") : t("requestQuotation")}
        </button>
      </div>
    </div>
  );
}
