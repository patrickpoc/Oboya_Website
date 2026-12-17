"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { classifyPayResponse, resolveIntentKey, type IntentKey, type PayErrorKey } from "@/components/checkout/payment-ui";

/**
 * Re-pays an existing order. A 409 test_confirmation_required opens the test dialog (`testOpen`); `confirm()` re-posts
 * with confirmTest and the same Idempotency-Key. The server re-validates the frozen order lines.
 */
export function useRetryPayment(orderId: string | undefined, currency: string | null | undefined) {
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PayErrorKey | null>(null);
  const [testOpen, setTestOpen] = useState(false);
  const keyRef = useRef<IntentKey>(null);
  const inflight = useRef(false);

  // Back/forward cache restores a page frozen mid-redirect: unlock it.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      inflight.current = false;
      setBusy(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const run = useCallback(async (confirmTest = false) => {
    if (!orderId || !currency || inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    const intent = resolveIntentKey(keyRef.current, `${orderId}|${currency}`);
    keyRef.current = intent;
    try {
      const res = await fetch("/api/shop/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": intent.key },
        credentials: "same-origin",
        body: JSON.stringify({ orderId, currency, locale, ...(confirmTest ? { confirmTest: true } : {}) }),
      });
      const outcome = classifyPayResponse(res.status, (await res.json().catch(() => ({}))) as { redirectUrl?: string; error?: string });
      if (outcome.kind === "redirect") {
        window.location.assign(outcome.url);
        return;
      }
      if (outcome.kind === "testConfirm") setTestOpen(true);
      else {
        if (!outcome.keepKey) keyRef.current = null;
        setError(outcome.key);
      }
    } catch {
      setError("generic");
    }
    inflight.current = false;
    setBusy(false);
  }, [orderId, currency, locale]);

  return { busy, error, testOpen, closeTest: () => setTestOpen(false), run, retry: () => run(false), confirm: () => { setTestOpen(false); return run(true); } };
}
