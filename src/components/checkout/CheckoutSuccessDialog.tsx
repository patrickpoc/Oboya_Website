"use client";

import { CheckCircle2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { QuotePricing } from "@/lib/shop/quote-pricing";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

export function CheckoutSuccessDialog({
  referenceId,
  confirmationMessage,
  pricing,
  orderId,
  hasSamples = false,
  onClose,
}: {
  referenceId: string | null;
  confirmationMessage?: string;
  pricing?: QuotePricing;
  /** When set (signed-in flow), links to the order tracking page. */
  orderId?: string | null;
  /** The request included sample items. */
  hasSamples?: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("shop");
  const tCheckout = useTranslations("checkout");

  return (
    <Dialog
      open={Boolean(referenceId)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent overlayClassName="z-[120] bg-oboya-blue-dark/40 backdrop-blur-sm" className="z-[121] gap-0 rounded-2xl bg-white p-8 text-center sm:max-w-md">
        <CheckCircle2 className="mx-auto size-14 text-oboya-green" aria-hidden />
        <DialogTitle className="mt-4 font-display text-xl font-semibold text-oboya-blue-dark">
          {confirmationMessage?.trim() || t("quoteSentTitle")}
        </DialogTitle>
        <DialogDescription className="mt-3 text-sm leading-relaxed text-oboya-blue-dark/70">
          {pricing === "mixed"
            ? t("quoteSentBodyMixed")
            : pricing === "quote_only"
              ? t("quoteSentBodyQuoteOnly")
              : t("quoteSentBody")}
        </DialogDescription>
        {hasSamples ? (
          <p className="mt-3 text-sm font-medium text-oboya-orange">{tCheckout("sampleNote")}</p>
        ) : null}
        <div className="mt-6 rounded-xl bg-oboya-soft-white px-4 py-3">
          <p className="text-xs uppercase tracking-wide text-oboya-blue-dark/75">
            {t("quoteSentReference")}
          </p>
          <p className="mt-1 font-mono text-lg font-semibold tracking-wide text-oboya-blue-dark">
            {referenceId}
          </p>
        </div>
        {orderId ? (
          <Link
            href={`/account/orders/${orderId}`}
            className={buttonVariants({
              variant: "outline",
              className: "mt-6 h-11 w-full rounded-full border-oboya-blue text-oboya-blue",
            })}
          >
            {tCheckout("trackOrder")}
          </Link>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          className={buttonVariants({
            className:
              "mt-3 h-11 w-full rounded-full bg-oboya-blue text-white hover:bg-oboya-blue/90",
          })}
        >
          {t("quoteSentClose")}
        </button>
      </DialogContent>
    </Dialog>
  );
}
