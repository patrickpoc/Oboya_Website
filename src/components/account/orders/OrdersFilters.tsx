"use client";

import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { Input } from "@/components/ui/input";
import type { OrderListFilter } from "@/lib/account/orders.shared";
import { ORDER_LIST_FILTERS } from "@/lib/account/orders.shared";
import { cn } from "@/lib/utils";

const FOCUS_RING = "focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none";

/** Status chips (links, state in the URL) + search by reference/SKU (GET form). */
export function OrdersFilters({ filter, q }: { filter: OrderListFilter; q: string }) {
  const t = useTranslations("account.orders");
  const router = useRouter();
  const inputId = useId();
  const hrefFor = (f: OrderListFilter) => ({ pathname: "/account/orders" as const, query: { ...(f !== "all" ? { filter: f } : {}), ...(q ? { q } : {}) } });

  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div role="group" aria-label={t("filters.label")} className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:px-0 md:pb-0 [&::-webkit-scrollbar]:hidden">
        {ORDER_LIST_FILTERS.map((f) => {
          const active = f === filter;
          return (
            <Link
              key={f}
              href={hrefFor(f)}
              aria-current={active ? "true" : undefined}
              className={cn(
                "inline-flex h-11 shrink-0 snap-start items-center rounded-full border px-4 text-sm font-medium whitespace-nowrap",
                active ? "border-oboya-blue bg-oboya-blue text-white" : "border-border bg-white text-oboya-blue-dark hover:border-oboya-green/50 hover:bg-oboya-soft-white",
                FOCUS_RING
              )}
            >
              {t(`filters.${f}`)}
            </Link>
          );
        })}
      </div>
      <form
        role="search"
        className="relative flex items-center"
        onSubmit={(e) => {
          e.preventDefault();
          const value = (new FormData(e.currentTarget).get("q") as string | null)?.trim() ?? "";
          router.push({ pathname: "/account/orders", query: { ...(filter !== "all" ? { filter } : {}), ...(value ? { q: value } : {}) } });
        }}
      >
        <label htmlFor={inputId} className="sr-only">{t("search.label")}</label>
        <Search className="pointer-events-none absolute left-3 size-4 text-oboya-blue-dark/50" aria-hidden />
        <Input
          id={inputId}
          name="q"
          type="search"
          defaultValue={q}
          placeholder={t("search.placeholder")}
          autoComplete="off"
          enterKeyHint="search"
          maxLength={40}
          className="h-11 w-full rounded-full bg-white pr-11 pl-9 md:w-64"
        />
        {q ? (
          <Link href={hrefFor(filter)} aria-label={t("search.clear")} className={cn("absolute right-0 flex size-11 items-center justify-center rounded-full text-oboya-blue-dark/60 hover:text-oboya-blue-dark", FOCUS_RING)}>
            <X className="size-4" aria-hidden />
          </Link>
        ) : (
          <button type="submit" aria-label={t("search.submit")} className={cn("absolute right-0 flex size-11 items-center justify-center rounded-full text-oboya-blue-dark/60 hover:text-oboya-blue-dark", FOCUS_RING)}>
            <Search className="size-4" aria-hidden />
          </button>
        )}
      </form>
    </div>
  );
}
