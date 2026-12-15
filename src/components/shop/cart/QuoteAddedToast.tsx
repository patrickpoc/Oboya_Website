"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { toast, Toaster } from "sonner";
import { useShop } from "@/contexts/ShopContext";
import { QUOTE_ITEM_ADDED_EVENT } from "@/contexts/shop/model";

/** Confirms an add-to-quote with a toast; the quote list opens only from its action. */
export function QuoteAddedToast() {
  const t = useTranslations("shop");
  const { countryCode, setCartOpen } = useShop();

  useEffect(() => {
    if (!countryCode) return;
    const onAdded = () =>
      toast.success(t("quoteAddedToast"), {
        action: { label: t("viewQuoteList"), onClick: () => setCartOpen(true) },
      });
    window.addEventListener(QUOTE_ITEM_ADDED_EVENT, onAdded);
    return () => window.removeEventListener(QUOTE_ITEM_ADDED_EVENT, onAdded);
  }, [countryCode, setCartOpen, t]);

  return <Toaster position="top-center" offset={88} />;
}
