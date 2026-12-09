"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Download, Keyboard, SlidersHorizontal, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/layout/AdminPageHeader";
import { AccessDenied } from "@/components/admin/permissions/AccessDenied";
import { Can } from "@/components/admin/permissions/Can";
import { EmptyState, ErrorState, FilterBar, SearchInput, useUrlFilters } from "@/components/admin/common";
import { SavedViewsBar, type BuiltinView } from "@/components/admin/saved-views/SavedViewsBar";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAdmin } from "@/contexts/AdminContext";
import {
  CUSTOMER_PAGE_SIZES,
  DEFAULT_CUSTOMER_COLUMNS,
  DEFAULT_CUSTOMER_QUERY,
  customerQueryToParams,
  parseCustomerColumns,
  parseCustomerListQuery,
  pickCustomerFilters,
  type CustomerColumn,
  type CustomerListQuery,
  type CustomerSort,
} from "@/lib/cms/customers/list-query";
import type { AdminCustomerRow } from "@/lib/cms/customers/types";
import { ColumnsMenu } from "./ColumnsMenu";
import { CustomerFilters, type CustomerFilterValues } from "./CustomerFilters";
import { CustomerPreview } from "./CustomerPreview";
import { CustomerTable, detailHref } from "./CustomerTable";
import { KeyboardHelp } from "./KeyboardHelp";
import { ApiError, apiJson, selectClass, useLatest } from "./shared";

const COLUMNS_STORAGE_KEY = "oboya-admin-customers-columns";
const URL_DEFAULTS = {
  q: "", country: "", type: "", status: "", completeness: "", hasOrders: "", from: "", to: "",
  sort: DEFAULT_CUSTOMER_QUERY.sort as string, dir: DEFAULT_CUSTOMER_QUERY.dir as string, page: "1", limit: String(DEFAULT_CUSTOMER_QUERY.limit),
};

const BUILTIN_VIEWS: Array<{ id: "all" | "incomplete" | "blocked" | "openOrders"; filters: Record<string, string> }> = [
  { id: "all", filters: {} },
  { id: "incomplete", filters: { completeness: "incomplete" } },
  { id: "blocked", filters: { status: "blocked" } },
  { id: "openOrders", filters: { hasOrders: "open" } },
];

const sameFilters = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  JSON.stringify(pickCustomerFilters(a as Partial<CustomerListQuery>)) === JSON.stringify(pickCustomerFilters(b as Partial<CustomerListQuery>));

const isTypingTarget = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable || Boolean(el.closest("[role='dialog']"));
};

export function CustomersList() {
  const t = useTranslations("admin.customers");
  const tCommon = useTranslations("admin.common");
  const router = useRouter();
  const { can } = useAdmin();
  const canEdit = can("customers", "edit");

  const { filters: urlFilters, setFilters, reset } = useUrlFilters(URL_DEFAULTS);
  const query = useMemo(() => parseCustomerListQuery(urlFilters), [urlFilters]);

  const [rows, setRows] = useState<AdminCustomerRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [search, setSearch] = useState(query.q);
  const [columns, setColumns] = useState<CustomerColumn[]>(DEFAULT_CUSTOMER_COLUMNS);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [preview, setPreview] = useState<AdminCustomerRow | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedView, setSelectedView] = useState<{ id: string; filters: Record<string, unknown> } | null>(null);
  const searchRef = useRef<HTMLDivElement | null>(null);

  // Column preferences survive reloads (per browser).
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(COLUMNS_STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate once from localStorage
      if (raw) setColumns(parseCustomerColumns(JSON.parse(raw)));
    } catch {
      /* ignore */
    }
  }, []);
  const updateColumns = (next: CustomerColumn[]) => {
    const parsed = parseCustomerColumns(next);
    setColumns(parsed);
    try {
      window.localStorage.setItem(COLUMNS_STORAGE_KEY, JSON.stringify(parsed));
    } catch {
      /* ignore */
    }
  };

  const patchQuery = useCallback(
    (patch: Partial<Record<keyof CustomerListQuery, string>>, keepPage = false) => {
      setFilters({ ...patch, ...(keepPage ? {} : { page: "1" }) });
    },
    [setFilters]
  );

  // Debounced search → URL.
  useEffect(() => {
    if (search === query.q) return;
    const handle = window.setTimeout(() => patchQuery({ q: search }), 300);
    return () => window.clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to typing, not to URL round-trips
  }, [search]);

  // Fetch when the (validated) query changes.
  const queryString = customerQueryToParams(query).toString();
  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on query change; loading flag is set before awaiting the API
    setLoading(true);
    apiJson<{ items: AdminCustomerRow[]; total: number }>(`/api/cms/customers?${queryString}`, { signal: controller.signal })
      .then((data) => {
        setRows(data.items);
        setTotal(data.total);
        setError(null);
        setFocusedIndex(-1);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string }).name === "AbortError") return;
        setError(err instanceof Error ? err.message : t("loadFailed"));
        setRows([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [queryString, refreshKey, t]);

  const builtinViews = useMemo<BuiltinView[]>(
    () => BUILTIN_VIEWS.map((view) => ({ ...view, label: t(`views.${view.id}`) })),
    [t]
  );
  const activeViewId =
    builtinViews.find((v) => sameFilters(v.filters, query))?.id ??
    (selectedView && sameFilters(selectedView.filters, query) ? selectedView.id : null);

  const applyView = (view: { id: string; filters: Record<string, unknown>; columns?: string[]; sort?: string | null }) => {
    const next: Record<string, string> = { ...URL_DEFAULTS, limit: String(query.limit) };
    for (const [key, value] of Object.entries(view.filters)) if (typeof value === "string" && key in next) next[key] = value;
    if (view.sort) {
      const [sort, dir] = view.sort.split(":");
      if (sort) next.sort = sort;
      if (dir) next.dir = dir;
    }
    setSearch(next.q);
    setFilters(next);
    if (view.columns && view.columns.length > 0) updateColumns(parseCustomerColumns(view.columns));
    setSelectedView({ id: view.id, filters: view.filters });
  };

  const toggleSort = (sort: CustomerSort) => {
    const dir = query.sort === sort ? (query.dir === "asc" ? "desc" : "asc") : sort === "name" || sort === "country" ? "asc" : "desc";
    patchQuery({ sort, dir }, true);
  };

  const toggleBlock = async (row: AdminCustomerRow) => {
    const action = row.status === "blocked" ? "unblock" : "block";
    if (action === "block" && !confirm(t("actions.blockConfirm", { name: row.legalName }))) return;
    try {
      await apiJson(`/api/cms/customers/${row.id}/status`, { method: "POST", body: JSON.stringify({ action }) });
      toast.success(t(action === "block" ? "actions.blocked" : "actions.unblocked"));
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: action === "block" ? "blocked" : "active" } : r)));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tCommon("updateFailed"));
    }
  };

  const exportCsv = async () => {
    try {
      const res = await fetch(`/api/cms/customers/export?${queryString}`, { cache: "no-store" });
      if (res.status === 429) throw new ApiError(t("actions.exportLimit"), 429);
      if (!res.ok) throw new Error(t("actions.exportFailed"));
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `customers-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(t("actions.exported"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("actions.exportFailed"));
    }
  };

  // Keyboard: / search · j/k rows · Enter open · Space preview · Esc close · ? help
  const latest = useLatest({ rows, focusedIndex, preview, helpOpen });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { rows, focusedIndex, preview, helpOpen } = latest.current;
      if (e.key === "Escape") {
        if (preview) setPreview(null);
        else if (helpOpen) setHelpOpen(false);
        else setFocusedIndex(-1);
        return;
      }
      if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        searchRef.current?.querySelector("input")?.focus();
      } else if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        setFocusedIndex(Math.min(rows.length - 1, focusedIndex + 1));
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        setFocusedIndex(Math.max(0, focusedIndex - 1));
      } else if (e.key === "Enter" && focusedIndex >= 0 && rows[focusedIndex]) {
        router.push(detailHref(rows[focusedIndex].id));
      } else if (e.key === " " && focusedIndex >= 0 && rows[focusedIndex]) {
        e.preventDefault();
        setPreview(rows[focusedIndex]);
      } else if (e.key === "?") {
        setHelpOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [latest, router]);

  const filterValues: CustomerFilterValues = {
    country: query.country, type: query.type, status: query.status, completeness: query.completeness,
    hasOrders: query.hasOrders, from: query.from, to: query.to,
  };
  const activeFilterCount = Object.values(filterValues).filter(Boolean).length;
  const hasFilters = activeFilterCount > 0 || Boolean(query.q);
  const from = total === 0 ? 0 : (query.page - 1) * query.limit + 1;
  const to = Math.min(total, query.page * query.limit);
  const lastPage = Math.max(1, Math.ceil(total / query.limit));

  const emptyState = (
    <EmptyState
      icon={UsersRound}
      title={hasFilters ? t("empty.filteredTitle") : t("empty.title")}
      description={hasFilters ? t("empty.filteredDescription") : t("empty.description")}
      action={
        hasFilters ? (
          <Button variant="outline" size="sm" className="rounded-full" onClick={() => { setSearch(""); reset(); }}>
            {tCommon("clearFilters")}
          </Button>
        ) : undefined
      }
    />
  );

  return (
    <Can module="customers" action="view" fallback={<AccessDenied />}>
      <AdminPageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <>
            <Button variant="ghost" size="sm" className="hidden h-8 gap-1.5 rounded-full text-xs md:inline-flex" onClick={() => setHelpOpen(true)}>
              <Keyboard className="size-3.5" /> {t("actions.shortcuts")}
            </Button>
            <Can module="customers" action="edit">
              <Button variant="outline" size="sm" className="h-8 gap-1.5 rounded-full text-xs" onClick={() => void exportCsv()} disabled={total === 0}>
                <Download className="size-3.5" /> {t("actions.exportCsv")}
              </Button>
            </Can>
          </>
        }
      />

      <div className="space-y-3">
        <SavedViewsBar
          scope="customers"
          builtin={builtinViews}
          activeId={activeViewId}
          onSelect={applyView}
          current={() => ({ filters: pickCustomerFilters(query), columns, sort: `${query.sort}:${query.dir}` })}
          canShare={canEdit}
        />

        <FilterBar
          showReset={hasFilters}
          onReset={() => { setSearch(""); reset(); }}
          actions={<ColumnsMenu value={columns} onChange={updateColumns} />}
        >
          <div ref={searchRef} className="relative w-full sm:max-w-sm">
            <SearchInput value={search} onChange={setSearch} placeholder={t("search")} className="sm:max-w-sm" />
            <kbd className="pointer-events-none absolute top-1/2 right-8 hidden -translate-y-1/2 rounded border border-border bg-oboya-soft-white px-1 text-[10px] text-muted-foreground sm:block" aria-hidden>
              /
            </kbd>
          </div>
          <div className="hidden flex-wrap items-center gap-2 lg:flex">
            <CustomerFilters values={filterValues} onChange={(patch) => patchQuery(patch)} />
          </div>
          <Button variant="outline" size="sm" className="h-8 gap-1.5 rounded-full text-xs lg:hidden" onClick={() => setFiltersOpen(true)}>
            <SlidersHorizontal className="size-3.5" />
            {t("filters.open")}
            {activeFilterCount > 0 ? <span className="rounded-full bg-oboya-blue px-1.5 text-[10px] text-white">{activeFilterCount}</span> : null}
          </Button>
        </FilterBar>

        {error && !loading ? (
          <ErrorState message={error} onRetry={() => setRefreshKey((k) => k + 1)} />
        ) : (
          <CustomerTable
            rows={rows}
            columns={columns}
            loading={loading}
            sort={query.sort}
            dir={query.dir}
            onSort={toggleSort}
            focusedIndex={focusedIndex}
            onFocusRow={setFocusedIndex}
            onPreview={setPreview}
            onToggleBlock={canEdit ? (row) => void toggleBlock(row) : undefined}
            emptyState={emptyState}
          />
        )}

        {total > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
            <span className="tabular-nums">{t("pagination.range", { from, to, total })}</span>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5">
                {t("pagination.perPage")}
                <select value={query.limit} onChange={(e) => patchQuery({ limit: e.target.value })} className={selectClass}>
                  {CUSTOMER_PAGE_SIZES.map((size) => (
                    <option key={size} value={size}>{size}</option>
                  ))}
                </select>
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={query.page <= 1}
                  onClick={() => patchQuery({ page: String(query.page - 1) }, true)}
                  aria-label={tCommon("previousPage")}
                  className="flex size-11 items-center justify-center rounded-md border border-border disabled:opacity-40 md:size-8"
                >
                  <ChevronLeft className="size-3.5" />
                </button>
                <span className="min-w-14 text-center tabular-nums">{query.page} / {lastPage}</span>
                <button
                  type="button"
                  disabled={query.page >= lastPage}
                  onClick={() => patchQuery({ page: String(query.page + 1) }, true)}
                  aria-label={tCommon("nextPage")}
                  className="flex size-11 items-center justify-center rounded-md border border-border disabled:opacity-40 md:size-8"
                >
                  <ChevronRight className="size-3.5" />
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <CustomerPreview row={preview} onClose={() => setPreview(null)} />
      <KeyboardHelp open={helpOpen} onOpenChange={setHelpOpen} />

      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))]">
          <SheetHeader>
            <SheetTitle>{t("filters.open")}</SheetTitle>
          </SheetHeader>
          <div className="px-4 pb-4 [&_select]:h-11 [&_select]:max-w-none [&_select]:flex-1 [&_input]:h-11 [&_input]:flex-1">
            <CustomerFilters stacked values={filterValues} onChange={(patch) => patchQuery(patch)} />
            <div className="mt-4 flex gap-2">
              <Button variant="outline" className="flex-1 rounded-full" onClick={() => { setSearch(""); reset(); }}>
                {tCommon("clearFilters")}
              </Button>
              <Button className="flex-1 rounded-full bg-oboya-blue hover:bg-oboya-blue/90" onClick={() => setFiltersOpen(false)}>
                {t("filters.apply")}
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </Can>
  );
}
