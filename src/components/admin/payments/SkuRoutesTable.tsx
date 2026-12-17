"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePermission } from "@/contexts/AdminContext";
import { sendJson, type GatewayAccount, type SkuRoute } from "./types";

const selectClass = "h-9 rounded-md border border-border/70 bg-white px-2 text-sm text-oboya-blue-dark";

export function SkuRoutesTable({ accounts, routes, onChanged }: { accounts: GatewayAccount[]; routes: SkuRoute[]; onChanged: () => void | Promise<void> }) {
  const t = useTranslations("admin.payments.routes");
  const tErr = useTranslations("admin.payments.errors");
  const canEdit = usePermission("payments", "edit");
  const [query, setQuery] = useState("");
  const [value, setValue] = useState("");
  const [bulk, setBulk] = useState("");
  const [type, setType] = useState<"auto" | "product">("auto");
  const [accountId, setAccountId] = useState("");
  const [priority, setPriority] = useState("0");
  const [busy, setBusy] = useState(false);
  const byId = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const selected = accountId || accounts.find((a) => a.isDefault && a.countryCode === "BR")?.id || accounts[0]?.id || "";

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return routes;
    return routes.filter((r) =>
      [r.matchValue, r.label ?? "", byId.get(r.accountId)?.slug ?? "", r.notes ?? ""].some((x) => x.toLowerCase().includes(q))
    );
  }, [routes, query, byId]);

  const submit = async (body: Record<string, unknown>) => {
    setBusy(true);
    const res = await sendJson("/api/cms/payments/routes", "POST", { accountId: selected, matchType: type, priority: Number(priority) || 0, ...body });
    setBusy(false);
    const saved = Number(res.data.saved ?? 0);
    const rejected = (res.data.rejected as Array<{ value: string; reason: string }> | undefined) ?? [];
    if (saved > 0) toast.success(t("saved", { count: saved }));
    if (rejected.length) {
      toast.error(t("rejected", { count: rejected.length, details: rejected.slice(0, 5).map((r) => `${r.value} (${t(`reasons.${r.reason}`)})`).join(", ") }));
    } else if (!res.ok && saved === 0) toast.error(tErr("routeFailed"));
    if (saved > 0) { setValue(""); setBulk(""); await onChanged(); }
  };

  const remove = async (id: string) => {
    if (!window.confirm(t("confirmDelete"))) return;
    const res = await sendJson(`/api/cms/payments/routes/${id}`, "DELETE");
    if (!res.ok) toast.error(tErr("deleteFailed"));
    await onChanged();
  };

  return (
    <section className="grid gap-4 rounded-xl border border-border/70 bg-white p-4">
      <header>
        <h2 className="font-display text-lg font-semibold text-oboya-blue-dark">{t("title")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("description")}</p>
      </header>
      {canEdit ? (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-end gap-2">
            <select className={selectClass} value={type} onChange={(e) => setType(e.target.value as "auto" | "product")} aria-label={t("type")}>
              <option value="auto">{t("typeAuto")}</option><option value="product">{t("typeProduct")}</option>
            </select>
            <Input className="w-56" placeholder={t("value")} value={value} onChange={(e) => setValue(e.target.value)} maxLength={120} />
            <select className={selectClass} value={selected} onChange={(e) => setAccountId(e.target.value)} aria-label={t("account")}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.slug}</option>)}
            </select>
            <Input className="w-24" type="number" value={priority} onChange={(e) => setPriority(e.target.value)} aria-label={t("priority")} />
            <Button type="button" size="sm" disabled={busy || !value.trim()} onClick={() => void submit({ value })}>{t("add")}</Button>
          </div>
          <details>
            <summary className="cursor-pointer text-sm text-oboya-blue">{t("bulk")}</summary>
            <p className="mt-1 text-xs text-muted-foreground">{t("bulkHint")}</p>
            <textarea className="mt-2 h-28 w-full rounded-md border border-border/70 p-2 font-mono text-xs" value={bulk} onChange={(e) => setBulk(e.target.value)} />
            <Button type="button" size="sm" className="mt-2" disabled={busy || !bulk.trim()} onClick={() => void submit({ bulk })}>{t("bulkSubmit")}</Button>
          </details>
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-2">
        <Input className="max-w-xs" placeholder={t("search")} value={query} onChange={(e) => setQuery(e.target.value)} />
        <span className="text-xs text-muted-foreground">{t("counter", { count: routes.length })}</span>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-oboya-blue">
              <tr><th className="p-2">{t("sku")}</th><th className="p-2">{t("product")}</th><th className="p-2">{t("account")}</th><th className="p-2">{t("priority")}</th><th className="p-2">{t("notes")}</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const acc = byId.get(r.accountId);
                const inactive = !acc || !acc.enabled || !acc.credentials.configured;
                return (
                  <tr key={r.id} className="border-t border-border/50">
                    <td className="p-2 font-mono text-xs">{r.matchValue} <span className="text-muted-foreground">({t(r.matchType)})</span></td>
                    <td className="p-2">{r.label ?? ""}</td>
                    <td className="p-2">{acc?.slug ?? "?"}{inactive ? <span className="ml-2 text-xs text-oboya-orange">{t("inactive")}</span> : null}</td>
                    <td className="p-2">{r.priority}</td>
                    <td className="p-2">{r.notes ?? ""}</td>
                    <td className="p-2 text-right">{canEdit ? <Button type="button" variant="ghost" size="sm" onClick={() => void remove(r.id)}>{t("delete")}</Button> : null}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
