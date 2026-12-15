"use client";

import { Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useShop } from "@/contexts/ShopContext";
import { getShopCatalog } from "@/lib/shop/catalog";
import { parseQuickOrder, resolveQuickOrder } from "@/lib/shop/quick-order";

/** Paste "SKU, qty" lines, review matches, then add them to the quotation list (MOQ respected, with a warning). */
export function QuickOrderPanel({ className }: { className?: string }) {
  const t = useTranslations("checkout.quickOrder");
  const { addItem, countryCode, catalogReady, shopConfig } = useShop();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [added, setAdded] = useState(false);

  const result = useMemo(() => {
    const lines = parseQuickOrder(text);
    if (!lines.length || !catalogReady) return null;
    const products = getShopCatalog().products.filter((product) => {
      const enabled = product.enabledCountries ?? product.availability;
      return !countryCode || Boolean(enabled?.[countryCode]);
    });
    return resolveQuickOrder(lines, products);
  }, [text, catalogReady, countryCode]);

  if (!shopConfig.rfq.enabled) return null;

  const confirm = () => {
    if (!result?.matched.length) return;
    for (const line of result.matched) {
      addItem(line.productId, line.quantity, line.variantId);
    }
    setAdded(true);
    setText("");
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setAdded(false);
          setOpen(true);
        }}
        className={
          className ??
          "inline-flex h-10 items-center gap-2 rounded-full border border-border bg-white px-3.5 text-sm font-medium text-oboya-blue-dark hover:border-oboya-blue hover:text-oboya-blue"
        }
      >
        <Zap className="size-4" aria-hidden />
        {t("open")}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent overlayClassName="z-[120] bg-oboya-blue-dark/40 backdrop-blur-sm" className="z-[121] max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("hint")}</DialogDescription>
          </DialogHeader>
          <textarea
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setAdded(false);
            }}
            rows={6}
            aria-label={t("title")}
            placeholder={t("placeholder")}
            className="w-full resize-y rounded-lg border border-border px-3 py-2 font-mono text-base sm:text-sm"
          />
          {result ? (
            <div className="space-y-2 text-sm" aria-live="polite">
              {result.matched.length ? (
                <p className="font-medium text-oboya-blue">{t("matched", { count: result.matched.length })}</p>
              ) : null}
              {result.matched
                .filter((line) => line.belowMoq)
                .map((line) => (
                  <p key={`${line.productId}-${line.variantId ?? ""}`} className="text-xs text-oboya-orange">
                    {t("belowMoq", { sku: line.sku, moq: line.moq })}
                  </p>
                ))}
              {result.unmatched.length ? (
                <p className="text-oboya-orange">
                  {t("unmatched", { count: result.unmatched.length })} {result.unmatched.join(", ")}
                </p>
              ) : null}
            </div>
          ) : null}
          {added ? (
            <p className="text-sm font-medium text-oboya-blue" role="status">
              {t("added")}
            </p>
          ) : null}
          <button
            type="button"
            onClick={confirm}
            disabled={!result?.matched.length}
            className={buttonVariants({
              className:
                "min-h-11 rounded-full bg-oboya-green text-oboya-blue-dark hover:bg-oboya-green/90 sm:min-h-8",
            })}
          >
            {t("add")}
          </button>
        </DialogContent>
      </Dialog>
    </>
  );
}
