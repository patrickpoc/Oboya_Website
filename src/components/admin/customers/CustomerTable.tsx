"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, Ban, Eye, ExternalLink, ShieldCheck, Users } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CountryFlag } from "@/components/ui/country-flag";
import { EntityAvatar, TableSkeleton } from "@/components/admin/common";
import type { AdminCustomerRow } from "@/lib/cms/customers/types";
import type { CustomerColumn, CustomerSort } from "@/lib/cms/customers/list-query";
import { CustomerStatusPill, useFormatters } from "./shared";
import { cn } from "@/lib/utils";

type Props = {
  rows: AdminCustomerRow[];
  columns: CustomerColumn[];
  loading: boolean;
  sort: CustomerSort;
  dir: "asc" | "desc";
  onSort: (sort: CustomerSort) => void;
  focusedIndex: number;
  onFocusRow: (index: number) => void;
  onPreview: (row: AdminCustomerRow) => void;
  onToggleBlock?: (row: AdminCustomerRow) => void;
  emptyState: React.ReactNode;
};

const SORT_FOR_COLUMN: Partial<Record<CustomerColumn, CustomerSort>> = {
  customer: "name",
  country: "country",
  lastActivity: "lastActivity",
  created: "created",
  status: "status",
};

export const detailHref = (id: string) => `/admin/customers/${id}`;

/** Dense, sortable table (≥ md) and cards (< md); keyboard focus ring follows `focusedIndex`. */
export function CustomerTable({
  rows, columns, loading, sort, dir, onSort, focusedIndex, onFocusRow, onPreview, onToggleBlock, emptyState,
}: Props) {
  const t = useTranslations("admin.customers");
  const tType = useTranslations("admin.customers.type");
  const { relative, date } = useFormatters();
  const focusedRef = useRef<HTMLTableRowElement | null>(null);

  useEffect(() => {
    focusedRef.current?.scrollIntoView({ block: "nearest" });
  }, [focusedIndex]);

  if (loading) return <TableSkeleton columns={Math.min(columns.length + 1, 7)} rows={8} />;
  if (rows.length === 0) return <>{emptyState}</>;

  const cell = (row: AdminCustomerRow, column: CustomerColumn): React.ReactNode => {
    switch (column) {
      case "customer":
        return (
          <div className="flex min-w-0 items-center gap-2.5">
            <EntityAvatar name={row.legalName} size="sm" dimmed={row.status === "blocked"} />
            <div className="min-w-0">
              <Link
                href={detailHref(row.id)}
                className="block truncate font-medium text-oboya-blue-dark hover:text-oboya-blue-light hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                {row.legalName}
              </Link>
              {row.tradeName && row.tradeName !== row.legalName ? (
                <p className="truncate text-xs text-muted-foreground">{row.tradeName}</p>
              ) : null}
            </div>
          </div>
        );
      case "country":
        return (
          <span className="inline-flex items-center gap-1.5 font-mono text-xs" title={row.countryCode}>
            <CountryFlag code={row.countryCode} className="h-3 w-4 rounded-[2px]" />
            {row.countryCode}
          </span>
        );
      case "taxId":
        return row.taxIdMasked ? (
          <span className="font-mono text-xs text-oboya-blue-dark/80" title={row.taxIdType ?? undefined}>
            {row.taxIdMasked}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        );
      case "type":
        return <span className="text-xs">{tType(row.accountType)}</span>;
      case "members":
        return (
          <span className="inline-flex items-center gap-1 text-xs tabular-nums">
            <Users className="size-3 text-muted-foreground" /> {row.memberCount}
          </span>
        );
      case "openOrders":
        return row.openOrderCount > 0 ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums text-oboya-blue-dark">
            {row.openOrderCount}
            <span className="size-1.5 rounded-full bg-oboya-orange" aria-hidden />
          </span>
        ) : (
          <span className="text-xs tabular-nums text-muted-foreground">0</span>
        );
      case "lastActivity":
        return (
          <time dateTime={row.lastActivityAt} title={row.lastActivityAt} className="whitespace-nowrap text-xs">
            {relative(row.lastActivityAt)}
          </time>
        );
      case "created":
        return (
          <time dateTime={row.createdAt} className="whitespace-nowrap text-xs">
            {date(row.createdAt)}
          </time>
        );
      case "status":
        return <CustomerStatusPill row={row} />;
    }
  };

  const actions = (row: AdminCustomerRow) => (
    <div className="flex items-center justify-end gap-0.5">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onPreview(row);
        }}
        title={t("actions.preview")}
        aria-label={t("actions.preview")}
        className="inline-flex size-8 items-center justify-center rounded-md text-oboya-blue-dark/60 hover:bg-oboya-soft-white hover:text-oboya-blue"
      >
        <Eye className="size-4" />
      </button>
      {onToggleBlock ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleBlock(row);
          }}
          title={row.status === "blocked" ? t("actions.unblock") : t("actions.block")}
          aria-label={row.status === "blocked" ? t("actions.unblock") : t("actions.block")}
          className={cn(
            "inline-flex size-8 items-center justify-center rounded-md hover:bg-oboya-soft-white",
            row.status === "blocked" ? "text-oboya-green" : "text-oboya-blue-dark/60 hover:text-oboya-orange"
          )}
        >
          {row.status === "blocked" ? <ShieldCheck className="size-4" /> : <Ban className="size-4" />}
        </button>
      ) : null}
      <Link
        href={detailHref(row.id)}
        onClick={(e) => e.stopPropagation()}
        title={t("actions.open")}
        aria-label={t("actions.open")}
        className="inline-flex size-8 items-center justify-center rounded-md text-oboya-blue-dark/60 hover:bg-oboya-soft-white hover:text-oboya-blue-light"
      >
        <ExternalLink className="size-4" />
      </Link>
    </div>
  );

  return (
    <>
      {/* Mobile cards */}
      <ul className="space-y-2 md:hidden">
        {rows.map((row, index) => (
          <li key={row.id}>
            <Link
              href={detailHref(row.id)}
              className={cn(
                "block rounded-xl border border-border/60 bg-white p-4 shadow-sm active:bg-muted/30",
                index === focusedIndex && "ring-2 ring-oboya-blue-light"
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <EntityAvatar name={row.legalName} size="md" dimmed={row.status === "blocked"} />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-oboya-blue-dark">{row.legalName}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {row.countryCode} · {tType(row.accountType)}
                      {row.taxIdMasked ? ` · ${row.taxIdMasked}` : ""}
                    </p>
                  </div>
                </div>
                <CustomerStatusPill row={row} size="xs" />
              </div>
              <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Users className="size-3" /> {row.memberCount}
                </span>
                <span>
                  {t("columns.openOrders")}: <strong className="text-oboya-blue-dark">{row.openOrderCount}</strong>
                </span>
                <span className="ml-auto">{relative(row.lastActivityAt)}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>

      {/* Desktop table */}
      <div className="hidden overflow-x-auto rounded-xl border border-border/60 bg-white md:block">
        <Table className="text-sm">
          <TableHeader className="bg-oboya-soft-white/60">
            <TableRow>
              {columns.map((column) => {
                const sortKey = SORT_FOR_COLUMN[column];
                const active = sortKey && sortKey === sort;
                return (
                  <TableHead
                    key={column}
                    aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : undefined}
                    className={cn(
                      "h-9 whitespace-nowrap text-[11px] font-semibold uppercase tracking-wide text-oboya-blue-dark/70",
                      sortKey && "cursor-pointer select-none hover:text-oboya-blue-dark",
                      (column === "members" || column === "openOrders") && "w-24"
                    )}
                    onClick={sortKey ? () => onSort(sortKey) : undefined}
                  >
                    <span className="inline-flex items-center gap-1">
                      {t(`columns.${column}`)}
                      {active ? dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : null}
                    </span>
                  </TableHead>
                );
              })}
              <TableHead className="h-9 w-28" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, index) => {
              const focused = index === focusedIndex;
              return (
                <TableRow
                  key={row.id}
                  ref={focused ? focusedRef : undefined}
                  data-focused={focused || undefined}
                  tabIndex={-1}
                  onClick={() => onPreview(row)}
                  onMouseEnter={() => onFocusRow(index)}
                  className={cn(
                    "group cursor-pointer outline-none transition-colors",
                    focused ? "bg-oboya-blue/5 shadow-[inset_3px_0_0_var(--oboya-blue-light)]" : "hover:bg-oboya-soft-white/50",
                    row.status === "blocked" && "text-muted-foreground"
                  )}
                >
                  {columns.map((column) => (
                    <TableCell key={column} className="py-2">
                      {cell(row, column)}
                    </TableCell>
                  ))}
                  <TableCell className="py-1 pr-2">
                    <div className={cn("transition-opacity", focused ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100")}>
                      {actions(row)}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
