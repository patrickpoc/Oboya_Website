"use client";

import { useEffect, useState, type WheelEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  COOKIE_CONSENT_HIDE_STYLE_ID,
  COOKIE_CONSENT_OPEN_EVENT,
  acceptAllCookies,
  readCookieConsent,
  rejectOptionalCookies,
} from "@/lib/privacy/cookie-consent";

function showPrepaintHidden() {
  document.getElementById(COOKIE_CONSENT_HIDE_STYLE_ID)?.remove();
}

function passWheelToPage(event: WheelEvent<HTMLElement>) {
  if (event.ctrlKey) return;
  window.scrollBy({ top: event.deltaY, left: event.deltaX });
}

export function CookieConsentBanner() {
  const t = useTranslations("cookies");
  const locale = useLocale();
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const stored = readCookieConsent();
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (stored === null) showPrepaintHidden();
      setVisible(stored === null);
    });

    const open = () => {
      showPrepaintHidden();
      setVisible(true);
    };
    window.addEventListener(COOKIE_CONSENT_OPEN_EVENT, open);
    return () => {
      cancelled = true;
      window.removeEventListener(COOKIE_CONSENT_OPEN_EVENT, open);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      data-cookie-consent=""
      role="region"
      aria-label={t("title")}
      className="fixed inset-x-3 bottom-3 z-50 flex max-h-[35svh] flex-col gap-1.5 overflow-y-auto rounded-2xl border border-oboya-blue-dark/10 bg-white p-2 shadow-[0_8px_30px_rgba(1,32,63,0.18)] md:right-auto md:bottom-4 md:left-4 md:max-h-none md:max-w-sm md:gap-3 md:p-4"
      onWheel={passWheelToPage}
    >
      <div className="min-w-0">
        <p className="sr-only text-sm font-semibold text-oboya-blue-dark md:not-sr-only">{t("title")}</p>
        <p className="text-[0.6875rem] leading-snug text-oboya-blue-dark md:mt-1 md:text-[0.8125rem] md:leading-relaxed">
          {t.rich("body", {
            accept: (chunks) => (
              <span className="font-semibold text-oboya-blue-dark">{chunks}</span>
            ),
            privacyPolicy: (chunks) => (
              <a
                href={`/${locale}/privacy`}
                className="pointer-events-auto font-medium text-oboya-blue underline underline-offset-2"
              >
                {chunks}
              </a>
            ),
          })}
        </p>
      </div>
      <div className="pointer-events-auto flex shrink-0 gap-2" onWheel={passWheelToPage}>
        <button
          type="button"
          className="min-h-11 flex-1 rounded-full md:min-h-0 bg-oboya-blue-dark px-4 py-1 text-xs font-medium md:py-2 md:text-sm text-white"
          onClick={() => {
            acceptAllCookies();
            setVisible(false);
          }}
        >
          {t("accept")}
        </button>
        <button
          type="button"
          className="min-h-11 flex-1 rounded-full md:min-h-0 border border-oboya-blue-dark/20 bg-white px-4 py-1 text-xs font-medium md:py-2 md:text-sm text-oboya-blue-dark"
          onClick={() => {
            rejectOptionalCookies();
            setVisible(false);
          }}
        >
          {t("decline")}
        </button>
      </div>
    </div>
  );
}
