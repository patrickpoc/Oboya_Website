"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Columns3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  CUSTOMER_COLUMNS,
  DEFAULT_CUSTOMER_COLUMNS,
  LOCKED_CUSTOMER_COLUMNS,
  type CustomerColumn,
} from "@/lib/cms/customers/list-query";

type Props = { value: CustomerColumn[]; onChange: (columns: CustomerColumn[]) => void };

/** Small checklist popover for the visible table columns. */
export function ColumnsMenu({ value, onChange }: Props) {
  const t = useTranslations("admin.customers.columns");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = (column: CustomerColumn) => {
    const next = value.includes(column) ? value.filter((c) => c !== column) : [...value, column];
    onChange(CUSTOMER_COLUMNS.filter((c) => next.includes(c)));
  };

  return (
    <div ref={ref} className="relative">
      <Button variant="outline" size="sm" className="h-8 gap-1.5 rounded-full text-xs" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Columns3 className="size-3.5" />
        {t("label")}
      </Button>
      {open ? (
        <div role="menu" className="absolute right-0 z-30 mt-1 w-56 rounded-xl border border-border/60 bg-white p-2 shadow-lg">
          {CUSTOMER_COLUMNS.map((column) => {
            const locked = LOCKED_CUSTOMER_COLUMNS.includes(column);
            return (
              <label key={column} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-oboya-blue-dark hover:bg-oboya-soft-white">
                <input type="checkbox" checked={value.includes(column)} disabled={locked} onChange={() => toggle(column)} />
                {t(column)}
              </label>
            );
          })}
          <button
            type="button"
            className="mt-1 w-full rounded-md px-2 py-1.5 text-left text-xs font-medium text-oboya-blue-light hover:bg-oboya-soft-white"
            onClick={() => {
              onChange(DEFAULT_CUSTOMER_COLUMNS);
              setOpen(false);
            }}
          >
            {t("reset")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
