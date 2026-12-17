"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { errorKey, intentSignature, keepKeyAfterFailure, resolveIntentKey, toPayableLines, type IntentKey } from "@/components/checkout/payment-ui";
import { getPaymentEligibility, type IneligibleReason, type PublicGateway } from "@/lib/shop/checkout/payment";
import type { PayableLine } from "@/lib/shop/payments/types";

type StartResult = { ok: true } | { ok: false; testConfirm: true } | { ok: false; error: ReturnType<typeof errorKey>; reason?: IneligibleReason };

/**
 * Online payment of the current cart. Eligibility here only decides what to show; the server re-validates
 * everything (prices, market, routing) and answers 409 with a reason when the cart is not payable.
 */
export function usePayNow({
  items,
  countryCode,
  currency,
}: {
  items: Parameters<typeof toPayableLines>[0];
  countryCode: string | null;
  currency: string | null;
}) {
  const locale = useLocale();
  const [gateways, setGateways] = useState<PublicGateway[] | null>(null);
  const [redirecting, setRedirecting] = useState(false);
  const keyRef = useRef<IntentKey>(null);
  const inflight = useRef(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/shop/payments/config", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { gateways: [] }))
      .catch(() => ({ gateways: [] }))
      .then((d: { gateways?: PublicGateway[] }) => alive && setGateways(Array.isArray(d.gateways) ? d.gateways : []));
    return () => {
      alive = false;
    };
  }, []);

  // Back/forward cache restores a page frozen mid-redirect: unlock it.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      inflight.current = false;
      setRedirecting(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const lines = useMemo<PayableLine[]>(() => toPayableLines(items), [items]);
  const eligibility = useMemo(
    () =>
      gateways && countryCode && currency
        ? getPaymentEligibility({ lines, countryCode, currency, gateways })
        : ({ eligible: false, reason: "disabled" } as const),
    [gateways, lines, countryCode, currency]
  );

  /** Call only with a signed-in, complete account. Redirects to the gateway page on success. */
  const start = useCallback(async (confirmTest = false): Promise<StartResult> => {
    if (!currency) return { ok: false, error: "generic" };
    if (inflight.current) return { ok: false, error: "inProgress" };
    inflight.current = true;
    setRedirecting(true);
    const intent = resolveIntentKey(keyRef.current, intentSignature(lines, currency));
    keyRef.current = intent;
    let status: number | null = null;
    let code: string | undefined;
    try {
      const body = JSON.stringify({
        items: lines.map((l) => ({ productId: l.productId, variantId: l.variantId ?? null, quantity: l.quantity, ...(l.sample ? { sample: true } : {}) })),
        currency,
        locale,
        ...(confirmTest ? { confirmTest: true } : {}),
      });
      const res = await fetch("/api/shop/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": intent.key },
        credentials: "same-origin",
        body,
      });
      const data = (await res.json().catch(() => ({}))) as { redirectUrl?: string; error?: string; reason?: IneligibleReason };
      status = res.status;
      code = data.error;
      if (res.ok && typeof data.redirectUrl === "string" && data.redirectUrl.startsWith("https://")) {
        window.location.assign(data.redirectUrl);
        return { ok: true };
      }
      inflight.current = false;
      setRedirecting(false);
      if (code === "test_confirmation_required") return { ok: false, testConfirm: true };
      if (!keepKeyAfterFailure(status, code)) keyRef.current = null;
      return { ok: false, error: errorKey(res.status, data.error), reason: data.reason };
    } catch {
      inflight.current = false;
      setRedirecting(false);
      return { ok: false, error: "generic" };
    }
  }, [lines, currency, locale]);

  const testMode = Boolean(gateways?.some((g) => g.country === countryCode && g.currency === currency && g.testMode));

  return { ready: gateways !== null, eligibility, redirecting, start, testMode };
}
