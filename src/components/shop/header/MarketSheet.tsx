"use client";

import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useId, useRef } from "react";
import { useTranslations } from "next-intl";
import { CountrySelector } from "@/components/shop/toolbar/CountrySelector";
import { CurrencySelector } from "@/components/shop/toolbar/CurrencySelector";
import { useOverlayA11y } from "@/hooks/use-overlay-a11y";

/** Mobile bottom sheet with the country and currency selectors. */
export function MarketSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations("shop");
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useOverlayA11y({ open, onClose, containerRef: panelRef });

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-end">
      <button
        type="button"
        tabIndex={-1}
        aria-hidden
        onClick={onClose}
        className="absolute inset-0 bg-oboya-blue-dark/50"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative max-h-[85dvh] w-full overflow-y-auto overscroll-contain rounded-t-2xl bg-white p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-xl"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 id={titleId} className="text-base font-semibold text-oboya-blue-dark">
            {t("header.marketSettings")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("header.close")}
            className="flex size-11 items-center justify-center rounded-full text-oboya-blue-dark focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div className="flex flex-col gap-3">
          <CountrySelector className="w-full" />
          <CurrencySelector className="w-full" />
        </div>
      </div>
    </div>,
    document.body
  );
}
