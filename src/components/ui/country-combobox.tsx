"use client";

import { Check, ChevronDown, Search, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CountryFlag } from "@/components/ui/country-flag";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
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

/** Searchable country list: full-screen sheet on mobile, centered panel on desktop. ARIA combobox + listbox, keyboard driven. */
export function CountryPicker({
  open, onOpenChange, countries, value, onSelect, title, showDial,
}: {
  open: boolean; onOpenChange: (open: boolean) => void; countries: PickerCountry[]; value: string;
  onSelect: (code: string) => void; title: string; showDial?: boolean;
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
    <Dialog open={open} onOpenChange={(v) => { if (v) { setQuery(""); setActive(0); } onOpenChange(v); }}>
      <DialogContent
        showCloseButton={false}
        className="z-[200] inset-0 flex h-dvh max-h-none w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none p-0 sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-[min(34rem,80dvh)] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl"
      >
        <DialogTitle className="px-4 pt-4 pb-2 text-base font-semibold text-oboya-blue-dark">{title}</DialogTitle>
        <div className="flex items-center gap-2 border-b border-border/60 px-4 pb-3">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-oboya-blue-dark/50" aria-hidden />
            <input
              autoFocus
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
              className="h-11 w-full rounded-lg border border-input bg-white pr-3 pl-9 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>
          <button type="button" aria-label={t("close")} onClick={() => onOpenChange(false)} className="flex size-11 shrink-0 items-center justify-center rounded-full text-oboya-blue-dark/70 hover:bg-oboya-soft-white sm:hidden">
            <X className="size-5" aria-hidden />
          </button>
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
              className={cn("flex min-h-11 cursor-pointer items-center gap-3 px-4 text-sm text-oboya-blue-dark", i === idx && "bg-oboya-soft-white", c.code === value && "font-semibold")}
            >
              <Flag code={c.code} />
              <span className="min-w-0 flex-1 truncate">{c.name}</span>
              {showDial && <span className="shrink-0 tabular-nums text-oboya-blue-dark/60">{c.dial}</span>}
              {c.code === value && <Check className="size-4 shrink-0 text-oboya-green" aria-hidden />}
            </li>
          ))}
          {!results.length && <li role="presentation" className="px-4 py-6 text-center text-sm text-oboya-blue-dark/60">{t("empty")}</li>}
        </ul>
      </DialogContent>
    </Dialog>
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
  const countries = useCountryList(only);
  const current = countries.find((c) => c.code === value);
  return (
    <>
      <button
        id={id}
        type="button"
        aria-haspopup="dialog"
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
      <CountryPicker open={open} onOpenChange={setOpen} countries={countries} value={value} onSelect={onChange} title={label ?? t("title")} />
    </>
  );
}
