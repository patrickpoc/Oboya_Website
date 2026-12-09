"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { Can } from "@/components/admin/permissions/Can";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EMAIL_TEMPLATES } from "@/lib/email/types";
import { OUTBOX_STATUSES, type OutboxStats, type OutboxWarning } from "@/lib/cms/email-outbox/model";

type Item = {
  id: string; recipient: string; template: string; status: string; attempts: number;
  last_error: string | null; created_at: string;
};
type Filters = { status: string; template: string; from: string; to: string };

const selectClass = "h-9 rounded-md border border-border/70 bg-white px-2 text-sm text-oboya-blue-dark";

export function EmailOutboxPanel() {
  const t = useTranslations("admin.settings.emailOutbox");
  const [stats, setStats] = useState<OutboxStats | null>(null);
  const [warnings, setWarnings] = useState<OutboxWarning[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<Filters>({ status: "", template: "", from: "", to: "" });
  const limit = 25;

  const [tick, setTick] = useState(0);

  useEffect(() => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    for (const [k, v] of Object.entries(filters)) if (v) params.set(k, v);
    Promise.all([
      fetch("/api/cms/email-outbox/stats", { cache: "no-store" }),
      fetch(`/api/cms/email-outbox?${params}`, { cache: "no-store" }),
    ])
      .then(async ([s, l]) => {
        if (!s.ok || !l.ok) throw new Error("load");
        const sd = (await s.json()) as { stats: OutboxStats; warnings: OutboxWarning[] };
        const ld = (await l.json()) as { items: Item[]; total: number };
        setStats(sd.stats); setWarnings(sd.warnings); setItems(ld.items); setTotal(ld.total);
      })
      .catch(() => toast.error(t("loadFailed")));
  }, [page, filters, tick, t]);

  const act = async (url: string, body: unknown) => {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) toast.error(t("actionFailed"));
    setTick((n) => n + 1);
  };

  const setFilter = (key: keyof Filters, value: string) => { setPage(1); setFilters((f) => ({ ...f, [key]: value })); };
  const pages = Math.max(1, Math.ceil(total / limit));
  const cards: [string, string][] = stats ? [
    [t("stats.queued"), String(stats.queued)],
    [t("stats.sent24h"), String(stats.sent24h)],
    [t("stats.failed24h"), String(stats.failed24h)],
    [t("stats.oldest"), stats.oldestQueuedAt ? new Date(stats.oldestQueuedAt).toLocaleString() : t("stats.none")],
    [t("stats.budget"), t("stats.budgetValue", { used: stats.sentLastHour, limit: stats.hourlyBudget })],
  ] : [];

  return (
    <Can module="settings" action="view" fallback={<AccessDenied />}>
      <AdminPageHeader title={t("title")} description={t("description")} />
      <div className="mt-6 grid gap-4">
        {stats?.paused ? (
          <div role="alert" className="rounded-lg border border-oboya-orange/40 bg-oboya-soft-white p-3 text-sm text-oboya-blue-dark">{t("paused")}</div>
        ) : null}
        {warnings.map((w) => (
          <div key={w.code} role="alert" className={w.level === "critical"
            ? "rounded-lg border border-oboya-orange bg-oboya-orange/10 p-3 text-sm font-medium text-oboya-blue-dark"
            : "rounded-lg border border-oboya-yellow-dark/50 bg-oboya-yellow-light/30 p-3 text-sm text-oboya-blue-dark"}>
            {t(`warnings.${w.code}`)}
          </div>
        ))}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {cards.map(([label, value]) => (
            <div key={label} className="rounded-xl border border-border/60 bg-white p-4">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="mt-1 text-lg font-semibold text-oboya-blue-dark">{value}</p>
            </div>
          ))}
        </div>
        <Can module="settings" action="edit">
          {stats ? (
            <Button className="w-fit" variant={stats.paused ? "default" : "outline"}
              onClick={() => act("/api/cms/email-outbox/pause", { paused: !stats.paused })}>
              {stats.paused ? t("resume") : t("pause")}
            </Button>
          ) : null}
        </Can>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-xs">{t("filters.status")}
            <select className={selectClass} value={filters.status} onChange={(e) => setFilter("status", e.target.value)}>
              <option value="">{t("filters.all")}</option>
              {OUTBOX_STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs">{t("filters.template")}
            <select className={selectClass} value={filters.template} onChange={(e) => setFilter("template", e.target.value)}>
              <option value="">{t("filters.all")}</option>
              {EMAIL_TEMPLATES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs">{t("filters.from")}
            <Input type="date" value={filters.from} onChange={(e) => setFilter("from", e.target.value)} />
          </label>
          <label className="grid gap-1 text-xs">{t("filters.to")}
            <Input type="date" value={filters.to} onChange={(e) => setFilter("to", e.target.value)} />
          </label>
        </div>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border/60 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  {(["recipient", "template", "status", "attempts", "error", "created", "actions"] as const).map((c) => (
                    <th key={c} className="px-3 py-2 font-medium">{t(`columns.${c}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-3 py-2">{item.recipient}</td>
                    <td className="px-3 py-2">{item.template}</td>
                    <td className="px-3 py-2">{t(`status.${item.status}`)}</td>
                    <td className="px-3 py-2">{item.attempts}</td>
                    <td className="px-3 py-2">{item.last_error ?? ""}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{new Date(item.created_at).toLocaleString()}</td>
                    <td className="px-3 py-2">
                      <Can module="settings" action="edit">
                        {item.status === "failed" || item.status === "cancelled" ? (
                          <Button size="sm" variant="outline" onClick={() => act(`/api/cms/email-outbox/${item.id}`, { action: "retry" })}>{t("retry")}</Button>
                        ) : null}
                        {item.status === "queued" ? (
                          <Button size="sm" variant="outline" onClick={() => act(`/api/cms/email-outbox/${item.id}`, { action: "cancel" })}>{t("cancel")}</Button>
                        ) : null}
                      </Can>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex items-center gap-3 text-sm">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t("prev")}</Button>
          <span>{t("pageOf", { page, pages })}</span>
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t("next")}</Button>
        </div>
      </div>
    </Can>
  );
}
