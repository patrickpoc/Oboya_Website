"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Popover } from "@base-ui/react/popover";
import { Check, ChevronsUpDown, X } from "lucide-react";
import { CountryFlag } from "@/components/ui/country-flag";
import { cn } from "@/lib/utils";
import { getFlagCountryCodes } from "./country-flag-codes";

const fold = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function makeNamer(locale: string) {
  const make = (l: string) => {
    try {
      return new Intl.DisplayNames([l], { type: "region" });
    } catch {
      return null;
    }
  };
  const local = make(locale);
  const en = make("en");
  return {
    local: (c: string) => local?.of(c) ?? en?.of(c) ?? c,
    en: (c: string) => en?.of(c) ?? c,
  };
}

interface Props {
  value: string;
  onChange: (code: string) => void;
  id?: string;
  className?: string;
  /** Codes to badge with `markedLabel` (e.g. already used elsewhere). */
  markedCodes?: string[];
  /** Per-code count; when set, the badge uses `formatMarked` and selection is never redirected. */
  markedCounts?: Record<string, number>;
  formatMarked?: (count: number) => string;
  markedLabel?: string;
  /** When set, choosing a marked code calls this instead of `onChange`. */
  onSelectMarked?: (code: string) => void;
  /** Hide the "No country" row. */
  hideClear?: boolean;
  /** Trigger text when nothing is selected (defaults to the common placeholder). */
  placeholder?: string;
}

export function CountryFlagPicker({
  value,
  onChange,
  id,
  className,
  markedCodes,
  markedCounts,
  markedLabel,
  formatMarked,
  onSelectMarked,
  hideClear,
  placeholder,
}: Props) {
  const t = useTranslations("admin.common.countryPicker");
  const locale = useLocale();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const options = useMemo(() => {
    const n = makeNamer(locale);
    return getFlagCountryCodes()
      .map((code) => {
        const name = n.local(code);
        return { code, name, search: fold(`${name} ${n.en(code)} ${code}`) };
      })
      .sort((a, b) => a.name.localeCompare(b.name, locale));
  }, [locale]);

  const filtered = useMemo(() => {
    const q = fold(query.trim());
    return q ? options.filter((o) => o.search.includes(q)) : options;
  }, [options, query]);

  // Index 0 is the "Clear" row when there is no query; shift option indices.
  const hasClear = !query.trim() && !hideClear;
  const total = filtered.length + (hasClear ? 1 : 0);
  const current = options.find((o) => o.code === value);

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-idx="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const marked = useMemo(() => new Set(markedCodes ?? []), [markedCodes]);

  const choose = (code: string) => {
    if (code && onSelectMarked && marked.has(code)) onSelectMarked(code);
    else onChange(code);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, total - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (total === 0) return;
      if (hasClear && active === 0) choose("");
      else choose(filtered[active - (hasClear ? 1 : 0)].code);
    }
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setQuery("");
          const idx = options.findIndex((x) => x.code === value);
          setActive(idx >= 0 ? idx + (hideClear ? 0 : 1) : 0);
        }
      }}
    >
      <Popover.Trigger
        id={id}
        aria-label={`${t("label")}: ${current?.name ?? placeholder ?? t("placeholder")}`}
        className={cn(
          "flex h-9 w-full items-center gap-2 rounded-md border bg-background px-2 text-sm",
          className
        )}
      >
        <span className="flex h-5 w-7 shrink-0 items-center justify-center overflow-hidden rounded-sm border">
          {current ? <CountryFlag code={current.code} /> : null}
        </span>
        <span className={cn("flex-1 truncate text-left", !current && "text-muted-foreground")}>
          {current ? `${current.name} (${current.code})` : (placeholder ?? t("placeholder"))}
        </span>
        <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={4} align="start" className="z-[100]">
          <Popover.Popup
            initialFocus
            className="w-72 rounded-md border bg-popover p-2 text-popover-foreground shadow-md"
          >
            <input
              autoFocus
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={total > 0 ? `${listId}-${active}` : undefined}
              aria-label={t("search")}
              placeholder={t("search")}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              className="mb-2 h-8 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <ul ref={listRef} id={listId} role="listbox" aria-label={t("label")} className="max-h-64 overflow-y-auto">
              {hasClear ? (
                <li
                  id={`${listId}-0`}
                  data-idx={0}
                  role="option"
                  aria-selected={!value}
                  onMouseMove={() => setActive(0)}
                  onClick={() => choose("")}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm text-muted-foreground",
                    active === 0 && "bg-accent text-accent-foreground"
                  )}
                >
                  <X className="size-4" aria-hidden />
                  {t("clear")}
                </li>
              ) : null}
              {filtered.map((o, i) => {
                const idx = i + (hasClear ? 1 : 0);
                return (
                  <li
                    key={o.code}
                    id={`${listId}-${idx}`}
                    data-idx={idx}
                    role="option"
                    aria-selected={o.code === value}
                    onMouseMove={() => setActive(idx)}
                    onClick={() => choose(o.code)}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm",
                      active === idx && "bg-accent text-accent-foreground"
                    )}
                  >
                    <span className="flex h-4 w-6 shrink-0 items-center justify-center overflow-hidden rounded-[2px] border">
                      <CountryFlag code={o.code} />
                    </span>
                    <span className="flex-1 truncate">{o.name}</span>
                    <span className="text-xs text-muted-foreground">{o.code}</span>
                    {markedCounts?.[o.code] && formatMarked ? (
                      <span className="rounded-full bg-oboya-green/15 px-1.5 py-0.5 text-[10px] font-medium text-oboya-green">
                        {formatMarked(markedCounts[o.code])}
                      </span>
                    ) : marked.has(o.code) && markedLabel ? (
                      <span className="rounded-full bg-oboya-green/15 px-1.5 py-0.5 text-[10px] font-medium text-oboya-green">
                        {markedLabel}
                      </span>
                    ) : null}
                    {o.code === value ? <Check className="size-4" aria-hidden /> : null}
                  </li>
                );
              })}
              {total === 0 ? (
                <li role="presentation" className="px-2 py-3 text-center text-sm text-muted-foreground">{t("empty")}</li>
              ) : null}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
