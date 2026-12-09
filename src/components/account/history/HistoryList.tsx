"use client";

import { History, Search } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { ReorderButton } from "@/components/account/orders/ReorderButton";
import { useAccountFormat } from "@/components/account/use-account-format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { HistoryDetail, HistoryEntry } from "@/lib/account/types";

/** Read-only legacy quote requests (linked by e-mail). Detail in a dialog; "Request again" re-validates items. */
export function HistoryList({ entries }: { entries: HistoryEntry[] }) {
  const t = useTranslations("account.history");
  const tErr = useTranslations("account.order.errors");
  const { date, money } = useAccountFormat();
  const router = useRouter();
  const [relinking, setRelinking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [detail, setDetail] = useState<HistoryDetail | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  async function relink() {
    setRelinking(true);
    setNotice(null);
    try {
      const res = await fetch("/api/account/history/relink", { method: "POST", credentials: "same-origin" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return setNotice(json.error === "rateLimited" ? tErr("rateLimited") : tErr("generic"));
      setNotice(t("relinked", { count: Number(json.linked) || 0 }));
      if (Number(json.linked) > 0) router.refresh();
    } catch {
      setNotice(tErr("generic"));
    } finally {
      setRelinking(false);
    }
  }

  async function open(id: string) {
    setLoadingId(id);
    try {
      const res = await fetch(`/api/account/history/${id}`, { credentials: "same-origin" });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.entry) setDetail(json.entry as HistoryDetail);
      else setNotice(tErr("generic"));
    } catch {
      setNotice(tErr("generic"));
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-oboya-blue-dark/70">{t("lead")}</p>
        <Button type="button" variant="outline" onClick={() => void relink()} disabled={relinking} className="h-11 shrink-0 rounded-full border-oboya-blue bg-white px-5 text-oboya-blue hover:bg-oboya-blue/5">
          <Search className="size-4" aria-hidden />
          {relinking ? t("relinking") : t("relink")}
        </Button>
      </div>
      <p className="text-sm text-oboya-blue-dark" aria-live="polite" role="status">{notice}</p>
      {entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-white p-8 text-center">
          <History className="mx-auto size-8 text-oboya-blue-dark/40" aria-hidden />
          <p className="mt-3 text-sm text-oboya-blue-dark/70">{t("empty")}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {entries.map((e) => (
            <li key={e.id} className="rounded-2xl border border-border/60 bg-white p-4 shadow-[var(--shadow-card)]">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <span className="font-mono text-sm font-semibold tracking-wide text-oboya-blue-dark">{e.reference ?? t("noReference")}</span>
                <span className="inline-flex h-7 items-center rounded-full bg-oboya-blue-dark/10 px-2.5 text-xs font-semibold text-oboya-blue-dark">{t(`status.${e.status}`)}</span>
              </div>
              <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-oboya-blue-dark/70">
                <span>{t("itemsCount", { count: e.itemCount })}</span>
                <span><time dateTime={e.createdAt}>{date(e.createdAt)}</time></span>
                {e.total !== null ? <span>{money(e.total, e.currency)}</span> : null}
                <span className="italic">{t("legacyHint")}</span>
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => void open(e.id)} disabled={loadingId === e.id} className="h-11 rounded-full px-5">
                  {t("view")}
                </Button>
                <ReorderButton endpoint={`/api/account/history/${e.id}/reorder`} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={detail !== null} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
          {detail ? (
            <>
              <DialogHeader>
                <DialogTitle className="font-mono">{t("detailTitle", { reference: detail.reference ?? t("noReference") })}</DialogTitle>
                <DialogDescription>
                  {t(`status.${detail.status}`)} · <time dateTime={detail.createdAt}>{date(detail.createdAt)}</time> · {t("legacyHint")}
                </DialogDescription>
              </DialogHeader>
              {detail.message ? (
                <div className="rounded-lg bg-oboya-soft-white p-3 text-sm whitespace-pre-wrap text-oboya-blue-dark/80">
                  <p className="text-xs font-semibold text-oboya-blue-dark/60">{t("yourMessage")}</p>
                  {detail.message}
                </div>
              ) : null}
              <h3 className="text-sm font-semibold text-oboya-blue-dark">{t("itemsTitle")}</h3>
              <ul className="divide-y divide-border/60">
                {detail.items.map((it, i) => (
                  <li key={`${it.sku ?? it.productId ?? i}-${i}`} className="flex items-center gap-3 py-2.5">
                    <div className="relative size-10 shrink-0 overflow-hidden rounded-lg bg-oboya-soft-white">
                      {it.image ? <Image src={it.image} alt="" fill sizes="40px" className="object-cover" unoptimized /> : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-oboya-blue-dark">{it.name}</p>
                      <p className="text-xs text-oboya-blue-dark/60">{it.sku ?? ""}</p>
                    </div>
                    <span className="shrink-0 text-xs text-oboya-blue-dark/70">{t("quantity", { quantity: it.quantity })}</span>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap justify-end gap-2">
                <ReorderButton endpoint={`/api/account/history/${detail.id}/reorder`} variant="primary" />
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
