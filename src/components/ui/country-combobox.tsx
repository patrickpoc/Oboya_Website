"use client";

import { Popover } from "@base-ui/react/popover";
import { Check, ChevronDown, Search } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CountryFlag } from "@/components/ui/country-flag";
import { searchCountries, type PickerCountry } from "@/lib/account/countries/search";
import { WORLD_COUNTRIES } from "@/lib/contact/world-countries";
import { cn } from "@/lib/utils";

const noop = () => () => {};

/**
 * Countries with localized names, sorted by name. The first client render uses English names
 * so it matches the server HTML; localized names (ICU differs between Node and browsers) apply after mount.
 */
export function useCountryList(only?: readonly string[]): PickerCountry[] {
  const locale = useLocale();
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  return useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    if (mounted) try { names = new Intl.DisplayNames([locale], { type: "region" }); } catch { /* English fallback */ }
    const allow = only ? new Set(only) : null;
    return WORLD_COUNTRIES.filter((c) => !allow || allow.has(c.code))
      .map((c) => ({ code: c.code, dial: c.dial, name: names?.of(c.code) ?? c.name, alt: c.name }))
      .sort((a, b) => a.name.localeCompare(b.name, mounted ? locale : "en"));
  }, [locale, mounted, only]);
}

export const Flag = ({ code }: { code: string }) => (
  <span className="inline-block h-[14px] w-[21px] shrink-0 overflow-hidden rounded-[2px] border border-border/40 leading-none" aria-hidden>
    <CountryFlag code={code} className="block" style={{ width: 21, height: 14, display: "block" }} />
  </span>
);

/** Searchable country list: popover anchored under `anchorRef` (portaled above dialogs, flips up when short on room). ARIA combobox + listbox, keyboard driven. */
export function CountryPicker({
  open, onOpenChange, anchorRef, returnFocusRef, countries, value, onSelect, title, showDial,
}: {
  open: boolean; onOpenChange: (open: boolean) => void; anchorRef: React.RefObject<HTMLElement | null>; returnFocusRef?: React.RefObject<HTMLElement | null>; countries: PickerCountry[];
  value: string; onSelect: (code: string) => void; title: string; showDial?: boolean;
}) {
  const t = useTranslations("common.countryPicker");
  const uid = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const results = useMemo(() => searchCountries(countries, query), [countries, query]);
  const idx = Math.min(active, Math.max(results.length - 1, 0));

  useEffect(() => {
    listRef.current?.querySelector(`[id="${uid}-${idx}"]`)?.scrollIntoView({ block: "nearest" });
  }, [idx, uid, results]);

  const pick = (code: string) => { onSelect(code); onOpenChange(false); };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive(Math.min(idx + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive(Math.max(idx - 1, 0)); }
    else if (e.key === "Home") { e.preventDefault(); setActive(0); }
    else if (e.key === "End") { e.preventDefault(); setActive(results.length - 1); }
    else if (e.key === "Enter") { e.preventDefault(); if (results[idx]) pick(results[idx].code); }
  };

  return (
    <Popover.Root open={open} onOpenChange={(v) => { if (v) { setQuery(""); setActive(0); } onOpenChange(v); }}>
      <Popover.Portal>
        <Popover.Positioner
          anchor={anchorRef}
          side="bottom"
          align="start"
          sideOffset={4}
          collisionPadding={8}
          positionMethod="fixed"
          className="z-[200]"
        >
          <Popover.Popup
            aria-label={title}
            initialFocus={() => document.getElementById(`${uid}-input`)}
            finalFocus={returnFocusRef ?? anchorRef}
            style={{ width: "max(var(--anchor-width), 18rem)", maxWidth: "calc(100vw - 1rem)", maxHeight: "min(18rem, var(--available-height))" }}
            className="flex flex-col overflow-hidden rounded-xl bg-popover text-popover-foreground shadow-lg ring-1 ring-foreground/10 outline-none"
          >
            <div className="relative shrink-0 border-b border-border/60 p-2">
              <Search className="pointer-events-none absolute top-1/2 left-5 size-4 -translate-y-1/2 text-oboya-blue-dark/50" aria-hidden />
              <input
                id={`${uid}-input`}
                role="combobox"
                aria-expanded
                aria-controls={`${uid}-list`}
                aria-activedescendant={results.length ? `${uid}-${idx}` : undefined}
                aria-autocomplete="list"
                aria-label={t("search")}
                placeholder={t("search")}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                value={query}
                onChange={(e) => { setQuery(e.target.value); setActive(0); }}
                onKeyDown={onKeyDown}
                onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}
                className="h-10 w-full rounded-lg border border-input bg-white pr-3 pl-9 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              />
            </div>
            <ul ref={listRef} id={`${uid}-list`} role="listbox" aria-label={title} className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1">
              {results.map((c, i) => (
                <li
                  key={c.code}
                  id={`${uid}-${i}`}
                  role="option"
                  aria-selected={c.code === value}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(c.code)}
                  onMouseMove={() => i !== idx && setActive(i)}
                  className={cn("flex min-h-10 cursor-pointer items-center gap-3 px-3 text-sm text-oboya-blue-dark", i === idx && "bg-oboya-soft-white", c.code === value && "font-semibold")}
                >
                  <Flag code={c.code} />
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  {showDial && <span className="shrink-0 tabular-nums text-oboya-blue-dark/60">{c.dial}</span>}
                  {c.code === value && <Check className="size-4 shrink-0 text-oboya-green" aria-hidden />}
                </li>
              ))}
              {!results.length && <li role="presentation" className="px-4 py-6 text-center text-sm text-oboya-blue-dark/60">{t("empty")}</li>}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Drop-in replacement for a country `<select>`. `only` restricts the list. */
export function CountryCombobox({
  id, value, onChange, only, label, disabled, className, "aria-invalid": invalid, "aria-describedby": describedBy,
}: {
  id?: string; value: string; onChange: (code: string) => void; only?: readonly string[]; label?: string;
  disabled?: boolean; className?: string; "aria-invalid"?: boolean; "aria-describedby"?: string;
}) {
  const t = useTranslations("common.countryPicker");
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const countries = useCountryList(only);
  const current = countries.find((c) => c.code === value);
  return (
    <>
      <button
        ref={btnRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        data-invalid={invalid || undefined}
        aria-describedby={describedBy}
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={cn("flex h-11 w-full items-center gap-2.5 rounded-lg border border-input bg-white px-3 text-left text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-[invalid]:border-destructive", className)}
      >
        {current ? <Flag code={current.code} /> : null}
        <span className={cn("min-w-0 flex-1 truncate", !current && "text-muted-foreground")}>{current?.name ?? t("placeholder")}</span>
        <ChevronDown className="size-4 shrink-0 text-oboya-blue-dark/60" aria-hidden />
      </button>
      <CountryPicker open={open} onOpenChange={setOpen} anchorRef={btnRef} countries={countries} value={value} onSelect={onChange} title={label ?? t("title")} />
    </>
  );
}
