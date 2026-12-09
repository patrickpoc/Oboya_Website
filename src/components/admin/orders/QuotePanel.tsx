"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { FileUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, cardClass, inputClass } from "@/components/admin/customers/shared";
import type { AdminOrderDetail } from "@/lib/cms/orders/types";
import { PDF_MAX_BYTES } from "@/lib/cms/orders/validation";
import { formatShopPrice } from "@/lib/shop/format-price";

const dayInput = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

/** Price each item, set the expiry, optionally attach the PDF, and publish the next version. */
export function QuotePanel({ order, onPublished }: { order: AdminOrderDetail; onPublished: (next: AdminOrderDetail) => void }) {
  const t = useTranslations("admin.orders.quote");
  const latest = order.versions[0];
  const [currency, setCurrency] = useState(latest?.currency ?? order.currency ?? "USD");
  const [prices, setPrices] = useState<string[]>(() =>
    order.items.map((item, i) => {
      const prev = latest?.lines[i]?.unitPrice ?? item.unitPrice;
      return prev === null || prev === undefined ? "" : String(prev);
    })
  );
  const [validUntil, setValidUntil] = useState(() => dayInput(order.defaultValidityDays));
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const total = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < order.items.length; i++) {
      if (prices[i].trim() === "") return null;
      sum += Number(prices[i]) * order.items[i].quantity;
    }
    return Math.round(sum * 100) / 100;
  }, [prices, order.items]);
  const invalid = prices.some((p) => p.trim() !== "" && !(Number(p) >= 0));

  const publish = async () => {
    if (file && (file.type !== "application/pdf" || file.size > PDF_MAX_BYTES)) {
      toast.error(t("fileInvalid"));
      return;
    }
    if (!confirm(t("confirm", { version: (order.versions[0]?.version ?? 0) + 1 }))) return;
    setSaving(true);
    try {
      const form = new FormData();
      form.set("payload", JSON.stringify({
        currency,
        lines: order.items.map((item, i) => ({ sku: item.sku, unitPrice: prices[i].trim() === "" ? null : Number(prices[i]) })),
        customerNote: note,
        validUntil: `${validUntil}T23:59:59.000Z`,
      }));
      if (file) form.set("file", file);
      const res = await fetch(`/api/cms/orders/${order.id}/versions`, { method: "POST", body: form, cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as { order?: AdminOrderDetail; error?: string };
      if (!res.ok || !data.order) throw new ApiError(data.error ?? t("failed"), res.status);
      toast.success(t("published"));
      onPublished(data.order);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("failed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={`${cardClass} p-5`}>
      <h2 className="mb-1 text-sm font-semibold text-oboya-blue-dark">{t("title", { version: (latest?.version ?? 0) + 1 })}</h2>
      <p className="mb-4 text-xs text-muted-foreground">{t("hint")}</p>
      <ul className="space-y-2">
        {order.items.map((item, i) => (
          <li key={item.id} className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-3 text-sm">
            <div className="min-w-0">
              <p className="truncate font-medium text-oboya-blue-dark">{item.name}</p>
              <p className="text-xs text-muted-foreground">{item.sku} · {item.quantity}{item.unit ? ` ${item.unit}` : ""}</p>
            </div>
            <input
              type="number" inputMode="decimal" min={0} step="0.01" value={prices[i]}
              aria-label={t("unitPrice", { name: item.name })} placeholder={t("onRequest")}
              onChange={(e) => setPrices((prev) => prev.map((p, j) => (j === i ? e.target.value : p)))}
              className={`${inputClass} text-right tabular-nums`}
            />
          </li>
        ))}
      </ul>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-xs text-muted-foreground">
          {t("currency")}
          <input value={currency} maxLength={3} onChange={(e) => setCurrency(e.target.value.toUpperCase())} className={inputClass} />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          {t("validUntil")}
          <input type="date" value={validUntil} min={dayInput(1)} onChange={(e) => setValidUntil(e.target.value)} className={inputClass} />
        </label>
        <p className="self-end pb-2 text-sm font-semibold tabular-nums text-oboya-blue-dark">
          {t("total")}: {total === null ? t("onRequest") : formatShopPrice(total, currency)}
        </p>
      </div>
      <label className="mt-3 block space-y-1 text-xs text-muted-foreground">
        {t("note")}
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={5000} rows={3} className="bg-white text-sm" />
      </label>
      <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border px-3 text-sm text-oboya-blue-dark">
        <FileUp className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate">{file ? file.name : t("attachPdf")}</span>
        <input type="file" accept="application/pdf" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <div className="mt-4 flex justify-end">
        <Button disabled={saving || invalid || !/^[A-Z]{3}$/.test(currency)} onClick={() => void publish()} className="h-11 rounded-full bg-oboya-green px-6 hover:bg-oboya-green/90 sm:h-10">
          {saving ? t("publishing") : t("publish")}
        </Button>
      </div>
    </section>
  );
}
