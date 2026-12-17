"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AlertCircle, ChevronLeft, ChevronRight, ClipboardList, Download, MessageSquare } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { Can } from "@/components/admin/permissions/Can";
import { EmptyState, ErrorState, FilterBar, FilterSelect, SearchInput, TableSkeleton, useUrlFilters } from "@/components/admin/common";
import { OrderStatusPill, apiJson, cardClass, useFormatters } from "@/components/admin/customers/shared";
import { SavedViewsBar, type BuiltinView } from "@/components/admin/saved-views/SavedViewsBar";
import { Button } from "@/components/ui/button";
import { formatShopPrice } from "@/lib/shop/format-price";
import { downloadExport } from "./download";
import { CountryFlag } from "@/components/ui/country-flag";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAdmin } from "@/contexts/AdminContext";
import { ORDER_STATUSES } from "@/lib/account/types";
import type { AdminOrderRow } from "@/lib/cms/orders/types";
import {
  DEFAULT_ORDER_QUERY, PAYMENT_GATEWAYS, PAYMENT_STATUSES, parseOrderListQuery, pickOrderFilters, type OrderListQuery,
} from "@/lib/cms/orders/validation";
import { WORLD_COUNTRIES } from "@/lib/contact/world-countries";

const URL_DEFAULTS = {
  q: "", status: "", assignee: "", country: "", kind: "", paymentStatus: "", gateway: "", account: "", from: "", to: "",
  sort: DEFAULT_ORDER_QUERY.sort as string, dir: DEFAULT_ORDER_QUERY.dir as string, page: "1",
};
const BUILTIN: { id: string; filters: Record<string, string> }[] = [
  { id: "all", filters: {} },
  { id: "action", filters: { status: "action" } },
  { id: "mine", filters: { assignee: "me" } },
  { id: "open", filters: { status: "open" } },
  { id: "quoted", filters: { status: "quoted" } },
  { id: "paid", filters: { kind: "purchase", paymentStatus: "paid" } },
  { id: "awaitingPayment", filters: { kind: "purchase", status: "awaiting_payment" } },
];
const sameFilters = (a: Record<string, unknown>, b: Partial<OrderListQuery>) =>
  JSON.stringify(pickOrderFilters(a as Partial<OrderListQuery>)) === JSON.stringify(pickOrderFilters(b));
const dateClass = "h-8 rounded-md border border-border/70 bg-white px-2 text-xs text-oboya-blue-dark";

export function OrdersList() {
  const t = useTranslations("admin.orders");
  const tStatus = useTranslations("admin.customers.detail.orders.status_");
  const tCommon = useTranslations("admin.common");
  const { can } = useAdmin();
  const { date, relative } = useFormatters();
  const { filters: urlFilters, setFilters, reset } = useUrlFilters(URL_DEFAULTS);
  const query = useMemo(() => parseOrderListQuery(urlFilters), [urlFilters]);

  const [rows, setRows] = useState<AdminOrderRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState(query.q);
  const [accounts, setAccounts] = useState<{ id: string; slug: string; label: string }[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState(false);
  const [sensitive, setSensitive] = useState(false);
  const [staff, setStaff] = useState<{ id: string; name: string }[]>([]);
  const [selectedView, setSelectedView] = useState<{ id: string; filters: Record<string, unknown> } | null>(null);

  useEffect(() => {
    apiJson<{ users: { id: string; name: string }[] }>("/api/cms/orders/assignees")
      .then((d) => setStaff(d.users))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (search === query.q) return;
    const handle = window.setTimeout(() => setFilters({ q: search, page: "1" }), 300);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to typing
  }, [search]);

  const qs = useMemo(() => {
    const p = new URLSearchParams();
    for (const key of Object.keys(URL_DEFAULTS) as (keyof typeof URL_DEFAULTS)[]) {
      const v = String(query[key]);
      if (v && v !== URL_DEFAULTS[key]) p.set(key, v);
    }
    return p.toString();
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on query change; loading flag is set before awaiting the API
    setLoading(true);
    apiJson<{ items: AdminOrderRow[]; total: number; accounts: { id: string; slug: string; label: string }[] }>(`/api/cms/orders?${qs}`, { signal: controller.signal })
      .then((d) => { setRows(d.items); setTotal(d.total); setAccounts(d.accounts ?? []); setSelected(new Set()); setError(null); })
      .catch((err: unknown) => {
        if ((err as { name?: string }).name === "AbortError") return;
        setError(err instanceof Error ? err.message : t("loadFailed"));
        setRows([]);
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [qs, refresh, t]);

  const builtin = useMemo<BuiltinView[]>(() => BUILTIN.map((v) => ({ ...v, label: t(`views.${v.id}`) })), [t]);
  const activeViewId =
    builtin.find((v) => sameFilters(v.filters, query))?.id ??
    (selectedView && sameFilters(selectedView.filters, query) ? selectedView.id : null);

  const applyView = (view: { id: string; filters: Record<string, unknown>; sort?: string | null }) => {
    const next: Record<string, string> = { ...URL_DEFAULTS };
    for (const [k, v] of Object.entries(view.filters)) if (typeof v === "string" && k in next) next[k] = v;
    if (view.sort) {
      const [sort, dir] = view.sort.split(":");
      if (sort) next.sort = sort;
      if (dir) next.dir = dir;
    }
    setSearch(next.q);
    setFilters(next);
    setSelectedView({ id: view.id, filters: view.filters });
  };

  const countries = useMemo(() => WORLD_COUNTRIES.map((c) => ({ value: c.code, label: `${c.name} (${c.code})` })), []);
  const hasFilters = Boolean(query.q || query.status || query.assignee || query.country || query.kind || query.paymentStatus || query.gateway || query.account || query.from || query.to);
  const showPayment = rows.some((r) => r.kind === "purchase");
  const tPay = useTranslations("admin.orders.paymentStatus_");
  const toggle = (id: string) => setSelected((prev) => { const next = new Set(prev); if (!next.delete(id)) next.add(id); return next; });
  const runExport = async (format: "csv" | "xlsx" | "json") => {
    setExporting(true);
    try {
      const scope = selected.size > 0 ? `ids=${[...selected].join(",")}` : qs;
      await downloadExport(`/api/cms/orders/export?format=${format}${sensitive ? "&sensitive=1" : ""}${scope ? `&${scope}` : ""}`);
      toast.success(t("export.done"));
    } catch (err) {
      toast.error(err instanceof Error ? `${t("export.failed")}: ${err.message}` : t("export.failed"));
    } finally {
      setExporting(false);
    }
  };
  const lastPage = Math.max(1, Math.ceil(total / query.limit));
  const from = total === 0 ? 0 : (query.page - 1) * query.limit + 1;
  const to = Math.min(total, query.page * query.limit);
  const clear = () => { setSearch(""); reset(); };

  const Flags = ({ row }: { row: AdminOrderRow }) => (
    <>
      {row.needsStaffAction ? (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-oboya-orange">
          <AlertCircle className="size-3" /> {t("needsAction")}
        </span>
      ) : null}
      {row.unreadMessages > 0 ? (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-oboya-blue">
          <MessageSquare className="size-3" /> {row.unreadMessages}
        </span>
      ) : null}
    </>
  );

  return (
    <Can module="customers" action="view" fallback={<AccessDenied />}>
      <AdminPageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Can module="payments" action="edit">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("export.button")}>
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Download className="size-3.5" /> {selected.size > 0 ? t("export.selected", { count: selected.size }) : t("export.filtered")}
              </span>
              <label className="flex items-center gap-1 text-xs text-muted-foreground">
                <input type="checkbox" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} /> {t("export.sensitive")}
              </label>
              {(["csv", "xlsx", "json"] as const).map((f) => (
                <Button key={f} variant="outline" size="sm" disabled={exporting} className="h-8 rounded-full text-xs uppercase" onClick={() => void runExport(f)}>
                  {t(`export.${f}`)}
                </Button>
              ))}
            </div>
          </Can>
        }
      />
      <div className="space-y-3">
        <SavedViewsBar
          scope="orders"
          builtin={builtin}
          activeId={activeViewId}
          onSelect={applyView}
          current={() => ({ filters: pickOrderFilters(query), columns: [], sort: `${query.sort}:${query.dir}` })}
          canShare={can("customers", "edit")}
        />
        <FilterBar showReset={hasFilters} onReset={clear}>
          <SearchInput value={search} onChange={setSearch} placeholder={t("search")} className="sm:max-w-sm" />
          <div className="flex flex-wrap items-center gap-2">
            <FilterSelect
              label={t("filters.status")}
              value={query.status}
              onChange={(status) => setFilters({ status, page: "1" })}
              options={[
                { value: "action", label: t("filters.action") },
                { value: "open", label: t("filters.open") },
                ...ORDER_STATUSES.map((s) => ({ value: s, label: tStatus(s) })),
              ]}
            />
            <FilterSelect
              label={t("filters.assignee")}
              value={query.assignee}
              onChange={(assignee) => setFilters({ assignee, page: "1" })}
              options={[
                { value: "me", label: t("filters.me") },
                { value: "unassigned", label: t("filters.unassigned") },
                ...staff.map((u) => ({ value: u.id, label: u.name })),
              ]}
            />
            <FilterSelect
              label={t("filters.kind")}
              value={query.kind}
              onChange={(kind) => setFilters({ kind, page: "1" })}
              options={[{ value: "rfq", label: t("filters.kindRfq") }, { value: "purchase", label: t("filters.kindPaid") }]}
            />
            <FilterSelect
              label={t("filters.paymentStatus")}
              value={query.paymentStatus}
              onChange={(paymentStatus) => setFilters({ paymentStatus, page: "1" })}
              options={PAYMENT_STATUSES.map((p) => ({ value: p, label: tPay(p) }))}
            />
            <FilterSelect
              label={t("filters.gateway")}
              value={query.gateway}
              onChange={(gateway) => setFilters({ gateway, page: "1" })}
              options={PAYMENT_GATEWAYS.map((g) => ({ value: g, label: t(`gateways.${g}`) }))}
            />
            <FilterSelect
              label={t("filters.account")}
              value={query.account}
              onChange={(account) => setFilters({ account, page: "1" })}
              options={accounts.map((a) => ({ value: a.id, label: a.label }))}
            />
            <FilterSelect label={t("filters.country")} value={query.country} onChange={(country) => setFilters({ country, page: "1" })} options={countries} />
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>{t("filters.from")}</span>
              <input type="date" value={query.from} onChange={(e) => setFilters({ from: e.target.value, page: "1" })} className={dateClass} />
            </label>
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>{t("filters.to")}</span>
              <input type="date" value={query.to} onChange={(e) => setFilters({ to: e.target.value, page: "1" })} className={dateClass} />
            </label>
          </div>
        </FilterBar>

        {error && !loading ? (
          <ErrorState message={error} onRetry={() => setRefresh((k) => k + 1)} />
        ) : loading ? (
          <TableSkeleton columns={6} rows={8} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title={hasFilters ? t("empty.filteredTitle") : t("empty.title")}
            description={hasFilters ? t("empty.filteredDescription") : t("empty.description")}
            action={hasFilters ? <Button variant="outline" size="sm" className="rounded-full" onClick={clear}>{tCommon("clearFilters")}</Button> : undefined}
          />
        ) : (
          <>
            <ul className="space-y-2 md:hidden">
              {rows.map((row) => (
                <li key={row.id}>
                  <Link href={`/admin/orders/${row.id}`} className="block rounded-xl border border-border/60 bg-white p-4 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-medium text-oboya-blue-dark">{row.reference}</span>
                      <OrderStatusPill status={row.status} />
                    </div>
                    <p className="mt-1 truncate font-medium text-oboya-blue-dark">{row.companyName}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>{row.countryCode}</span>
                      <span>{t("items", { count: row.itemCount })}</span>
                      <span>{row.assigneeName ?? t("filters.unassigned")}</span>
                      <span>{relative(row.updatedAt)}</span>
                      <Flags row={row} />
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
            <div className={`${cardClass} hidden overflow-x-auto md:block`}>
              <Table className="text-sm">
                <TableHeader className="bg-oboya-soft-white/60">
                  <TableRow>
                    <TableHead className="w-8"><span className="sr-only">{t("export.select")}</span></TableHead>
                    {(["reference", "company", "status", "assignee", "validity", "updated"] as const).map((c) => (
                      <TableHead key={c} className="text-[11px] uppercase tracking-wide">{t(`columns.${c}`)}</TableHead>
                    ))}
                    {showPayment ? (["total", "payment", "gateway"] as const).map((c) => (
                      <TableHead key={c} className="text-[11px] uppercase tracking-wide">{t(`columns.${c}`)}</TableHead>
                    )) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.id} className="hover:bg-oboya-soft-white/50">
                      <TableCell className="py-2">
                        <input type="checkbox" checked={selected.has(row.id)} onChange={() => toggle(row.id)} aria-label={t("export.select")} className="size-4 accent-[var(--oboya-blue)]" />
                      </TableCell>
                      <TableCell className="py-2">
                        <Link href={`/admin/orders/${row.id}`} className="font-mono text-xs font-medium text-oboya-blue-dark hover:text-oboya-blue-light hover:underline">
                          {row.reference}
                        </Link>
                        <p className="text-xs text-muted-foreground">{t("items", { count: row.itemCount })} · {date(row.createdAt)}</p>
                      </TableCell>
                      <TableCell className="py-2">
                        <p className="max-w-56 truncate font-medium text-oboya-blue-dark">{row.companyName}</p>
                        <span className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                          <CountryFlag code={row.countryCode} className="h-3 w-4 rounded-[2px]" /> {row.countryCode}
                        </span>
                      </TableCell>
                      <TableCell className="py-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <OrderStatusPill status={row.status} />
                          <Flags row={row} />
                        </div>
                      </TableCell>
                      <TableCell className="py-2 text-xs">{row.assigneeName ?? <span className="text-muted-foreground">{t("filters.unassigned")}</span>}</TableCell>
                      <TableCell className="py-2 text-xs">
                        {row.quoteValidUntil ? `v${row.currentQuoteVersion} · ${date(row.quoteValidUntil)}` : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="py-2 text-xs text-muted-foreground">{relative(row.updatedAt)}</TableCell>
                      {showPayment ? (
                        <>
                          <TableCell className="py-2 text-xs tabular-nums">
                            {row.totalAmount === null ? <span className="text-muted-foreground">—</span> : formatShopPrice(row.totalAmount, row.currency)}
                          </TableCell>
                          <TableCell className="py-2 text-xs">
                            {row.kind === "purchase" ? tPay(row.paymentStatus as "none") : <span className="text-muted-foreground">—</span>}
                          </TableCell>
                          <TableCell className="py-2 text-xs">
                            {row.gateway ? <>{t(`gateways.${row.gateway as "mercadopago"}`)}<p className="text-muted-foreground">{row.accountLabel}</p></> : <span className="text-muted-foreground">—</span>}
                          </TableCell>
                        </>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}

        {total > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
            <span className="tabular-nums">{t("pagination.range", { from, to, total })}</span>
            <div className="flex items-center gap-1">
              <button type="button" disabled={query.page <= 1} aria-label={tCommon("previousPage")} onClick={() => setFilters({ page: String(query.page - 1) })} className="flex size-11 items-center justify-center rounded-md border border-border disabled:opacity-40 md:size-8">
                <ChevronLeft className="size-3.5" />
              </button>
              <span className="min-w-14 text-center tabular-nums">{query.page} / {lastPage}</span>
              <button type="button" disabled={query.page >= lastPage} aria-label={tCommon("nextPage")} onClick={() => setFilters({ page: String(query.page + 1) })} className="flex size-11 items-center justify-center rounded-md border border-border disabled:opacity-40 md:size-8">
                <ChevronRight className="size-3.5" />
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </Can>
  );
}
