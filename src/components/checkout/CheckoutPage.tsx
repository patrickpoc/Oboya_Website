"use client";

import { House, Lock } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { isRfqErrorCode, isVisibleReason, type RfqErrorCode } from "@/components/checkout/payment-ui";
import { PaymentTestDialog } from "@/components/checkout/PaymentTestDialog";
import { usePayNow } from "@/components/checkout/usePayNow";
import { LoginDialog } from "@/components/account/auth/LoginDialog";
import { Turnstile, TURNSTILE_SITE_KEY } from "@/components/account/auth/Turnstile";
import { CheckoutLineItem } from "@/components/checkout/CheckoutLineItem";
import { CheckoutStickyBar, CHECKOUT_FORM_ID } from "@/components/checkout/CheckoutStickyBar";
import { CheckoutSuccessDialog } from "@/components/checkout/CheckoutSuccessDialog";
import { CheckoutUpsell } from "@/components/checkout/CheckoutUpsell";
import { CompletenessCard } from "@/components/checkout/CompletenessCard";
import { QuickOrderPanel } from "@/components/checkout/QuickOrderPanel";
import { PRIVACY_CHECKBOX_ID, RfqDetailsForm, type RfqFormState } from "@/components/checkout/RfqDetailsForm";
import { useCheckoutAccount } from "@/components/checkout/useCheckoutAccount";
import { AddToQuoteDialog } from "@/components/shop/quote/AddToQuoteDialog";
import { PendingItemsLine, PricingNotice } from "@/components/shop/cart/QuotePricingNotice";
import { CatalogLoading, RfqError } from "@/components/shop/states/ShopStateViews";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { LEAD_CLASS, SUBTITLE_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { useShop } from "@/contexts/ShopContext";
import { RfqDateError, RfqSubmitError } from "@/contexts/shop/useRfq";
import { Link, useRouter } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import type { CheckoutPageSettings } from "@/lib/cms/checkout-page/types";
import { formatShopPrice } from "@/lib/shop/format-price";
import { pickLocalizedLabel } from "@/lib/shop/localized-label";
import { getPrimaryOfficeByCountryCode } from "@/lib/shop/office-resolver";
import type { QuotePricing } from "@/lib/shop/quote-pricing";
import { useMapLocations } from "@/lib/shop/use-map-locations";
import { cn } from "@/lib/utils";

const EMPTY_FORM: RfqFormState = {
  company: "",
  contactName: "",
  email: "",
  phone: "",
  country: "",
  message: "",
  destinationCountry: "",
  destinationPort: "",
  desiredDate: "",
  incoterm: "",
  privacyAccepted: false,
  marketingOptIn: false,
};

const CARD = "rounded-2xl border border-border/60 bg-white p-4 shadow-[var(--shadow-card)] sm:p-6";
const CARD_TITLE = cn(SUBTITLE_CLASS, "text-oboya-blue-dark");
const BACK_PILL =
  "inline-flex h-10 items-center gap-2 rounded-full border border-border bg-white px-3.5 text-sm font-medium text-oboya-blue-dark hover:border-oboya-blue hover:text-oboya-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oboya-green";

/** A pending submit waits for sign-in / profile completion, then fires automatically. */
type Step = "idle" | "login" | "complete";

export function CheckoutPage({ settings }: { settings: CheckoutPageSettings }) {
  const t = useTranslations("checkout");
  const tShop = useTranslations("shop");
  const tPay = useTranslations("checkout.pay");
  const tAccount = useTranslations("account");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const {
    catalogReady,
    countryCode,
    currency,
    shopConfig,
    getLineItems,
    estimatedTotal,
    pendingCount,
    pricing,
    itemCount,
    updateQuantity,
    setItemSample,
    removeItem,
    submitRfq,
    rfqStatus,
    rfqReferenceId,
    rfqOrderId,
    resetRfqStatus,
  } = useShop();
  const { data: mapData } = useMapLocations();
  const [form, setForm] = useState<RfqFormState>(EMPTY_FORM);
  const [dateError, setDateError] = useState(false);
  const [rfqError, setRfqError] = useState<{ code: RfqErrorCode; sku: string; sig: string } | null>(null);
  const [submittedSamples, setSubmittedSamples] = useState(false);
  const [submittedPricing, setSubmittedPricing] = useState<QuotePricing | undefined>();
  const requireAccount = shopConfig.rfq.requireAccount === true;
  const lineItems = catalogReady ? getLineItems() : [];
  const [testDialogOpen, setTestDialogOpen] = useState(false);
  const [payPending, setPayPending] = useState(false);
  const pay = usePayNow({ items: lineItems, countryCode: countryCode ?? null, currency: currency ?? null });
  // Anonymous RFQ stays light: the account is only loaded when quotes need it or this market can take payments.
  const paymentsAvailable = pay.ready && (pay.eligibility.eligible || isVisibleReason(pay.eligibility.reason));
  const { account, refresh: refreshAccount } = useCheckoutAccount(requireAccount || paymentsAvailable);
  const [step, setStep] = useState<Step>("idle");
  const [privacyError, setPrivacyError] = useState(false);
  const [accountNotice, setAccountNotice] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const submitRef = useRef<HTMLButtonElement>(null);
  const searchParams = useSearchParams();
  const refParam = searchParams.get("ref")?.trim() ?? "";
  const urlReference = /^OBOYA-[A-Z]{2,5}-\d{1,8}$/.test(refParam) ? refParam : null;

  const intentRef = useRef<"rfq" | "pay">("rfq");
  const [payError, setPayError] = useState<string | null>(null);
  const office = countryCode
    ? getPrimaryOfficeByCountryCode(countryCode, locale, mapData ?? undefined)
    : null;
  const confirmation = pickLocalizedLabel(locale, "", shopConfig.rfq.confirmationI18n).trim();

  const cartSignature = lineItems.map((item) => `${item.productId}:${item.variantId ?? ""}:${item.quantity}`).join(",");

  const doSubmit = async () => {
    setDateError(false);
    setRfqError(null);
    try {
      setSubmittedPricing(pricing);
      setSubmittedSamples(lineItems.some((item) => item.sample));
      const referenceId = await submitRfq(
        // Captcha only in the legacy anonymous mode; signed-in account checkout needs none.
        requireAccount ? form : { ...form, captchaToken: captchaToken ?? undefined },
        office?.officeId ?? null
      );
      setForm(EMPTY_FORM);
      router.replace(`/checkout?ref=${encodeURIComponent(referenceId)}`);
    } catch (error) {
      if (error instanceof RfqDateError) setDateError(true);
      if (error instanceof RfqSubmitError && isRfqErrorCode(error.code)) {
        setRfqError({ code: error.code, sku: error.sku ?? "", sig: cartSignature });
      }
      // rfqStatus is set in ShopContext
      setCaptchaToken(null);
      setCaptchaKey((k) => k + 1);
    }
  };

  const doPay = async (confirmTest = false) => {
    setPayError(null);
    const result = await pay.start(confirmTest);
    if ("testConfirm" in result) return setTestDialogOpen(true);
    if (!result.ok) setPayError(result.reason ? `unavailable.${result.reason}` : `errors.${result.error}`);
  };

  /** Account mode: sign in → complete profile → send, without leaving the page. */
  const continueWithAccount = async () => {
    setAccountNotice(false);
    const fresh = await refreshAccount();
    if (fresh.status === "signedOut") return setStep("login");
    if (fresh.status === "ready" && !fresh.completeness.complete) return setStep("complete");
    if (fresh.status === "ready") {
      setStep("idle");
      return intentRef.current === "pay" ? doPay() : doSubmit();
    }
    setStep("idle");
    setAccountNotice(true);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.privacyAccepted) {
      setPrivacyError(true);
      document.getElementById(PRIVACY_CHECKBOX_ID)?.focus();
      return;
    }
    intentRef.current = "rfq";
    if (requireAccount) void continueWithAccount();
    else void doSubmit();
  };

  /** Payment always needs an account, whatever `requireAccount` says for quotes. */
  const handlePay = () => {
    intentRef.current = "pay";
    setPayPending(true);
    void continueWithAccount().finally(() => setPayPending(false));
  };

  /** LoginDialog closes both on success and on dismiss: re-check the session and only continue when signed in. */
  const handleLoginClose = () => {
    setStep("idle");
    void refreshAccount().then((fresh) => {
      if (fresh.status === "signedOut" || fresh.status === "unavailable") return;
      void continueWithAccount();
    });
  };

  if (!catalogReady) {
    return (
      <>
        <section className="bg-oboya-soft-white py-8 md:py-12">
          <Container size="wide">
            <header className="mb-6 max-w-3xl">
              <h1 className={cn(TITLE_CLASS, "text-oboya-blue-dark")}>{t("title")}</h1>
              <p className={cn(LEAD_CLASS, "mt-2 text-oboya-blue-dark/70")}>{t("lead")}</p>
            </header>
            <CatalogLoading />
          </Container>
        </section>
        <CheckoutSuccessDialog
          referenceId={urlReference}
          onClose={() => {
            resetRfqStatus();
            router.push("/shop");
          }}
        />
      </>
    );
  }

  const rfqEnabled = shopConfig.rfq.enabled;
  const hasItems = lineItems.length > 0;
  const hasUnavailable = lineItems.some((item) => item.unavailable);
  const unavailableCount = lineItems.filter((item) => item.unavailable).length;
  const pricedCount = lineItems.filter((item) => item.lineTotal !== null).length;
  const captchaReady = requireAccount || !TURNSTILE_SITE_KEY || Boolean(captchaToken);
  const canSubmit = rfqEnabled && hasItems && Boolean(currency) && !hasUnavailable && captchaReady;
  const submitting = rfqStatus === "submitting";
  const showTotal = pricing !== "quote_only" && Boolean(currency);
  const totalLabel = pricing === "mixed" ? t("partialTotal") : t("estimatedTotal");
  const totalValue = showTotal && currency ? formatShopPrice(estimatedTotal, currency) : null;
  const showForm = rfqEnabled && hasItems;
  const canPay = pay.eligibility.eligible && hasItems && !hasUnavailable;
  const payReason = !pay.eligibility.eligible && hasItems && pay.ready && isVisibleReason(pay.eligibility.reason) ? pay.eligibility.reason : null;

  return (
    <>
      <div className="bg-oboya-soft-white">
        <Container size="wide" className="py-6 md:py-10">
          <Link href="/shop" className={BACK_PILL}>
            <House className="size-4" aria-hidden />
            {tShop("header.backToShop")}
          </Link>

          <div className="float-right ml-3 mt-5 md:mt-6">
            <QuickOrderPanel />
          </div>
          <header className="mt-5 max-w-3xl md:mt-6">
            <h1 className={cn(TITLE_CLASS, "text-oboya-blue-dark")}>{t("title")}</h1>
            <p className={cn(LEAD_CLASS, "mt-2 text-oboya-blue-dark/70")}>{t("lead")}</p>
            {!rfqEnabled ? (
              <p className="mt-4 text-sm text-oboya-orange" role="status">
                {t("quotesDisabled")}
              </p>
            ) : null}
          </header>

          <div className="mt-6 grid grid-cols-1 items-start gap-4 md:mt-8 md:gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-8">
            {/* Items + request details */}
            <div className="min-w-0 space-y-4 md:space-y-6">
              <section className={CARD} aria-labelledby="checkout-items-title">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 id="checkout-items-title" className={CARD_TITLE}>
                    {t("itemsTitle")}
                  </h2>
                  {hasItems ? (
                    <p className="shrink-0 text-sm text-oboya-blue-dark/75">
                      {t("itemCount", { count: lineItems.length })}
                    </p>
                  ) : null}
                </div>
                {hasItems ? (
                  <div className="mt-2">
                    {lineItems.map((item) => (
                      <CheckoutLineItem
                        key={`${item.productId}-${item.variantId ?? "base"}`}
                        productId={item.productId}
                        variantId={item.variantId}
                        variantName={item.variantName}
                        quantity={item.quantity}
                        unitPrice={item.unitPrice}
                        unavailable={item.unavailable}
                        currency={currency ?? "USD"}
                        image={item.image}
                        sku={item.sku}
                        sample={item.sample}
                        onToggleSample={(on) => setItemSample(item.productId, on, item.variantId)}
                        onUpdateQuantity={(qty) => updateQuantity(item.productId, qty, item.variantId)}
                        onRemove={() => removeItem(item.productId, item.variantId)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="py-10 text-center">
                    <h3 className="font-semibold text-oboya-blue-dark">
                      {pickLocalizedLabel(locale, t("emptyTitle"), settings.copy.emptyTitleI18n)}
                    </h3>
                    <p className="mt-2 text-sm text-oboya-blue-dark/75">
                      {pickLocalizedLabel(locale, t("emptyBody"), settings.copy.emptyBodyI18n)}
                    </p>
                    <Link
                      href="/shop"
                      className={buttonVariants({
                        className: "mt-6 rounded-full bg-oboya-blue text-white hover:bg-oboya-blue/90",
                      })}
                    >
                      {t("backToShop")}
                    </Link>
                  </div>
                )}
              </section>

              {showForm ? (
                <section className={CARD} aria-labelledby="checkout-details-title">
                  <h2 id="checkout-details-title" className={CARD_TITLE}>
                    {t("detailsTitle")}
                  </h2>
                  <form
                    id={CHECKOUT_FORM_ID}
                    className="mt-4"
                    onSubmit={handleSubmit}
                  >
                    <RfqDetailsForm form={form} onChange={setForm} accountMode={requireAccount} dateError={dateError} privacyError={privacyError && !form.privacyAccepted} />
                    {!requireAccount ? (
                      <div className="mt-3 empty:hidden">
                        <Turnstile action="rfq" onToken={setCaptchaToken} resetKey={captchaKey} errorText={tAccount("login.captchaFailed")} />
                      </div>
                    ) : null}
                  </form>
                </section>
              ) : null}
            </div>

            {/* Summary */}
            <aside className="min-w-0 lg:sticky lg:top-24" aria-labelledby="checkout-summary-title">
              <section className={CARD}>
                <h2 id="checkout-summary-title" className={CARD_TITLE}>
                  {t("summaryTitle")}
                </h2>
                <dl className="mt-4 space-y-2.5 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="min-w-0 text-oboya-blue-dark/70">
                      {pricing === "mixed"
                        ? t("subtotalPriced", { count: pricedCount })
                        : t("subtotal", { count: itemCount - unavailableCount })}
                    </dt>
                    <dd className="shrink-0 font-medium text-oboya-blue-dark">
                      {showTotal && currency ? formatShopPrice(estimatedTotal, currency) : "—"}
                    </dd>
                  </div>
                  {settings.sections.freight ? (
                    <div className="flex justify-between gap-3">
                      <dt className="text-oboya-blue-dark/70">{t("freight")}</dt>
                      <dd className="text-xs text-oboya-blue-dark/75">{t("atQuotation")}</dd>
                    </div>
                  ) : null}
                  {settings.sections.coupon ? (
                    <div className="flex justify-between gap-3">
                      <dt className="text-oboya-blue-dark/70">{t("discounts")}</dt>
                      <dd className="text-xs text-oboya-blue-dark/75">{t("atQuotation")}</dd>
                    </div>
                  ) : null}
                  <div className="flex justify-between gap-3">
                    <dt className="text-oboya-blue-dark/70">{t("payment")}</dt>
                    <dd className="text-xs text-oboya-blue-dark/75">{t("atQuotation")}</dd>
                  </div>
                </dl>

                {showTotal ? (
                  <div className="mt-4 border-t border-border/60 pt-4">
                    <div className="flex items-end justify-between gap-3">
                      <p className="min-w-0 leading-snug font-semibold text-oboya-blue-dark">{totalLabel}</p>
                      <p className="shrink-0 text-2xl font-semibold text-oboya-blue">{totalValue}</p>
                    </div>
                    <PendingItemsLine count={pendingCount} className="mt-1 text-right" />
                  </div>
                ) : null}
                {pricing === "estimated" ? (
                  <p className="mt-2 text-xs text-oboya-blue-dark/75">{t("totalNote")}</p>
                ) : (
                  <PricingNotice pricing={pricing} className="mt-4" />
                )}

                {hasUnavailable ? (
                  <p className="mt-4 text-sm text-oboya-orange" role="alert">
                    {t("unavailableBlock", { currency: currency ?? "" })}
                  </p>
                ) : null}
                {rfqStatus === "error" ? (
                  <div className="mt-4">
                    {rfqError && rfqError.sig === cartSignature ? (
                      <p className="text-sm text-oboya-orange" role="alert">
                        {t(`errors.${rfqError.code}`, { sku: rfqError.sku })}
                      </p>
                    ) : (
                      <RfqError onRetry={resetRfqStatus} />
                    )}
                  </div>
                ) : null}
                {accountNotice ? (
                  <p className="mt-4 text-sm text-oboya-orange" role="alert">
                    {t("accountUnavailable")}
                  </p>
                ) : null}

                {canPay ? (
                  <div className="mt-5">
                    <button
                      type="button"
                      onClick={handlePay}
                      disabled={pay.redirecting || payPending || submitting}
                      className={buttonVariants({
                        className:
                          "h-auto min-h-12 w-full rounded-full bg-oboya-orange px-5 py-2 leading-tight whitespace-normal text-oboya-blue-dark hover:bg-oboya-orange/90",
                      })}
                    >
                      {pay.redirecting ? tPay("redirecting") : tPay("payNow")}
                    </button>
                    {pay.testMode ? (
                      <p className="mt-2 inline-block rounded-full bg-oboya-yellow-light px-2.5 py-0.5 text-xs font-semibold text-oboya-blue-dark">
                        {tPay("testBadge")}
                      </p>
                    ) : null}
                    <ul className="mt-2 space-y-0.5 text-xs text-oboya-blue-dark/75">
                      <li>{tPay("methods")}</li>
                      <li>{tPay("installments")}</li>
                      <li>{tPay("freightNote")}</li>
                      <li>{tPay("securedBy")}</li>
                    </ul>
                    <p className="mt-3 text-center text-xs text-oboya-blue-dark/75">{tPay("orRequestQuote")}</p>
                  </div>
                ) : payReason ? (
                  <p className="mt-4 text-sm text-oboya-blue-dark/80" role="status">
                    {tPay(`unavailable.${payReason}`)}
                  </p>
                ) : null}
                {payError ? (
                  <p className="mt-3 text-sm text-oboya-orange" role="alert">
                    {tPay(payError as never)}
                  </p>
                ) : null}

                <button
                  ref={submitRef}
                  type="submit"
                  form={CHECKOUT_FORM_ID}
                  disabled={!canSubmit || submitting}
                  className={buttonVariants({
                    className: cn(
                      canPay ? "mt-3" : "mt-5",
                      "h-auto min-h-12 w-full rounded-full bg-oboya-blue px-5 py-2 leading-tight whitespace-normal text-white hover:bg-oboya-blue/90"
                    ),
                  })}
                >
                  {submitting ? t("submitting") : t("requestQuotation")}
                </button>
                <p className="mt-2 text-center text-xs text-oboya-blue-dark/75">{t("responseTime")}</p>
                {requireAccount && showForm && account.status === "signedOut" ? (
                  <p className="mt-2 text-center text-xs text-oboya-blue-dark/75">{t("signInHint")}</p>
                ) : null}
                <Link
                  href="/shop"
                  className={buttonVariants({
                    variant: "outline",
                    className:
                      "mt-3 h-auto min-h-12 w-full rounded-full border border-oboya-green px-5 py-2 leading-tight whitespace-normal text-oboya-blue-dark hover:bg-oboya-green/10 hover:text-oboya-blue-dark",
                  })}
                >
                  {t("continueShopping")}
                </Link>
                {settings.sections.trust ? (
                  <p className="mt-4 flex items-start gap-2 text-xs text-oboya-blue-dark/75">
                    <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    <span>{pickLocalizedLabel(locale, t("trust"), settings.copy.trustI18n)}</span>
                  </p>
                ) : null}
                {requireAccount && account.status === "ready" && account.needsPassword ? (
                  <p className="mt-3 text-center text-xs">
                    <Link
                      href="/account/profile?setup=1&next=/checkout"
                      className="inline-flex min-h-11 items-center font-medium text-oboya-blue underline"
                    >
                      {t("passwordLink")}
                    </Link>
                  </p>
                ) : null}
              </section>
            </aside>
          </div>
        </Container>

        {settings.sections.upsell && hasItems ? (
          <Container size="wide" className="pb-24 empty:hidden md:pb-12 lg:pb-16">
            <div className="border-t border-border/60 pt-8 md:pt-10">
              <CheckoutUpsell />
            </div>
          </Container>
        ) : null}
      </div>

      {showForm ? (
        <CheckoutStickyBar
          anchorRef={submitRef}
          total={totalValue}
          totalLabel={totalLabel}
          itemCount={lineItems.length}
          disabled={!canSubmit}
          submitting={submitting}
          pay={canPay ? { onPay: handlePay, paying: pay.redirecting, pending: payPending, label: tPay("payNow"), testBadge: pay.testMode ? tPay("testBadge") : null, payingLabel: tPay("redirecting") } : null}
        />
      ) : null}

      <PaymentTestDialog
        open={testDialogOpen}
        onCancel={() => setTestDialogOpen(false)}
        onConfirm={() => {
          setTestDialogOpen(false);
          setPayPending(true);
          void doPay(true).finally(() => setPayPending(false));
        }}
      />

      <LoginDialog open={step === "login"} onClose={handleLoginClose} next={`/${locale}/checkout`} />

      {account.status === "ready" ? (
        <Dialog open={step === "complete"} onOpenChange={(open) => !open && setStep("idle")}>
          <DialogContent
            overlayClassName="z-[120] bg-oboya-blue-dark/40 backdrop-blur-sm"
            className="z-[121] block max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto overscroll-contain p-5 sm:p-6"
          >
            <DialogTitle className="sr-only">{t("complete.title")}</DialogTitle>
            <CompletenessCard
              embedded
              missing={account.completeness.missing}
              countryCode={account.countryCode}
              hasCompany={account.hasCompany}
              onSaved={() => void continueWithAccount()}
            />
          </DialogContent>
        </Dialog>
      ) : null}

      <AddToQuoteDialog />
      <CheckoutSuccessDialog
        referenceId={rfqStatus === "success" && rfqReferenceId ? rfqReferenceId : urlReference}
        confirmationMessage={confirmation || undefined}
        pricing={submittedPricing}
        hasSamples={submittedSamples}
        orderId={rfqStatus === "success" ? rfqOrderId : null}
        onClose={() => {
          resetRfqStatus();
          router.push("/shop");
        }}
      />
    </>
  );
}
