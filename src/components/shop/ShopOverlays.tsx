"use client";

import { CompareBar } from "@/components/shop/compare/CompareBar";
import { ProductDrawer } from "@/components/shop/drawers/ProductDrawer";
import { QuoteCart } from "@/components/shop/cart/QuoteCart";
import { QuoteCartFab, QuoteCartSheet } from "@/components/shop/cart/QuoteCartSheet";
import { QuoteAddedToast } from "@/components/shop/cart/QuoteAddedToast";
import { AddToQuoteDialog } from "@/components/shop/quote/AddToQuoteDialog";
import { useShop } from "@/contexts/ShopContext";

/** Shared shop overlays for catalog + product detail pages. */
export function ShopOverlays() {
  const { shopConfig } = useShop();
  const rfqEnabled = shopConfig.rfq.enabled;

  return (
    <>
      <ProductDrawer />
      <CompareBar />
      {rfqEnabled ? (
        <>
          <QuoteCart />
          <QuoteCartFab />
          <QuoteCartSheet />
          <AddToQuoteDialog />
          <QuoteAddedToast />
        </>
      ) : null}
    </>
  );
}
