"use client";

import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useShop } from "@/contexts/ShopContext";
import type { ReorderResult } from "@/lib/account/types";
import { cn } from "@/lib/utils";

type Props = {
  /** POST endpoint that re-validates the lines against the catalogue. */
  endpoint: string;
  className?: string;
  variant?: "primary" | "outline";
};

/** "Request again": server re-validates items, then they go into the local quote list (merge or replace). */
export function ReorderButton({ endpoint, className, variant = "outline" }: Props) {
  const t = useTranslations("account.order.reorder");
  const tErr = useTranslations("account.order.errors");
  const tOrder = useTranslations("account.order");
  const { items, addItem, clearCart, countryCode, isAllCountries, setCountry, shopConfig } = useShop();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ReorderResult | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState("");
  if (!shopConfig.rfq.enabled) return null;

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(endpoint, { method: "POST", credentials: "same-origin" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const code = typeof json.error === "string" ? json.error : "generic";
        setError(tErr.has(code) ? tErr(code) : tErr("generic"));
      } else {
        setResult(json as ReorderResult);
        setMode(items.length ? "merge" : "replace");
      }
      setOpen(true);
    } catch {
      setError(tErr("generic"));
      setOpen(true);
    } finally {
      setBusy(false);
    }
  }

  function confirm() {
    if (!result?.items.length) return;
    const noCountry = !countryCode || isAllCountries;
    if (noCountry) {
      if (!result.countryCode) {
        setError(t("noCountry"));
        return;
      }
      setCountry(result.countryCode, { keepListing: true });
    }
    if (mode === "replace") clearCart();
    for (const line of result.items) addItem(line.productId, line.quantity, line.variantId);
    setLive(t("done"));
    setOpen(false);
  }

  const cls = variant === "primary"
    ? "h-11 rounded-full bg-oboya-blue px-5 text-white hover:bg-oboya-blue-dark"
    : "h-11 rounded-full border-oboya-blue bg-white px-5 text-oboya-blue hover:bg-oboya-blue/5";

  return (
    <>
      <Button type="button" variant={variant === "primary" ? "default" : "outline"} onClick={() => void start()} disabled={busy} className={cn(cls, className)}>
        <RotateCcw className="size-4" aria-hidden />
        {busy ? t("working") : t("title")}
      </Button>
      <p className="sr-only" aria-live="polite">{live}</p>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>
              {error ? error : result && result.items.length === 0 ? t("nothing") : result ? t("body", { count: result.items.length }) : ""}
            </DialogDescription>
          </DialogHeader>
          {result && !error ? (
            <div className="space-y-3 text-sm text-oboya-blue-dark">
              {result.skipped.length ? (
                <p className="rounded-lg bg-oboya-yellow-light/30 p-3 text-oboya-yellow-dark">{t("skipped", { count: result.skipped.length })}</p>
              ) : null}
              {result.items.length ? (
                <ul className="max-h-40 space-y-1 overflow-y-auto text-oboya-blue-dark/80">
                  {result.items.map((l) => (
                    <li key={`${l.productId}:${l.variantId ?? ""}`} className="flex justify-between gap-3">
                      <span className="min-w-0 truncate">{l.name}</span>
                      <span className="shrink-0 font-mono text-xs">×{l.quantity}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {result.items.length && items.length ? (
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">{t("cartNotEmpty", { count: items.length })}</legend>
                  {(["merge", "replace"] as const).map((m) => (
                    <label key={m} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 has-checked:border-oboya-blue has-checked:bg-oboya-blue/5">
                      <input type="radio" name="reorder-mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="accent-oboya-blue" />
                      <span>{t(m)}</span>
                    </label>
                  ))}
                </fieldset>
              ) : null}
            </div>
          ) : null}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} className="h-11 rounded-full px-5">{tOrder("close")}</Button>
            {result?.items.length && !error ? (
              <Button type="button" onClick={confirm} className="h-11 rounded-full bg-oboya-blue px-5 text-white hover:bg-oboya-blue-dark">{t("confirm")}</Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
