"use client";

import { useEffect, useState } from "react";
import { regionLabel, REGION_IDS, type RegionId } from "@/lib/regions";
import { cn } from "@/lib/utils";

/** Region filter state synced with `?region=` (read after mount, unknown ids ignored). */
export function useRegionFilter(items: { regions?: unknown }[]) {
  void items;
  const available: RegionId[] = [...REGION_IDS];
  const [region, setRegion] = useState<RegionId | null>(null);

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("region");
    const match = REGION_IDS.find((id) => id === param);
    if (match) setRegion(match); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);

  const selectRegion = (next: RegionId | null) => {
    setRegion(next);
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("region", next);
    else url.searchParams.delete("region");
    window.history.replaceState(null, "", url);
  };

  return { available, region: region, selectRegion };
}

interface RegionFilterProps {
  available: RegionId[];
  value: RegionId | null;
  onChange: (id: RegionId | null) => void;
  locale: string;
  label: string;
  allLabel: string;
  tone?: "green" | "blue";
  className?: string;
}

export function RegionFilter({
  available,
  value,
  onChange,
  locale,
  label,
  allLabel,
  tone = "green",
  className,
}: RegionFilterProps) {
  const options: { id: RegionId | null; text: string }[] = [
    { id: null, text: allLabel },
    ...available.map((id) => ({ id, text: regionLabel(id, locale) })),
  ];
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "mb-8 flex flex-col gap-2 border-y border-oboya-blue-dark/10 py-3 md:mb-10 md:flex-row md:items-center md:gap-4",
        className
      )}
    >
      <label htmlFor="region-select" className="font-body text-xs font-semibold uppercase tracking-wider text-oboya-blue-dark/70 md:hidden">
        {label}
      </label>
      <select
        id="region-select"
        value={value ?? ""}
        onChange={(e) => onChange((e.target.value || null) as RegionId | null)}
        className={cn(
          "w-full rounded-lg border border-oboya-blue-dark/20 bg-white px-3 py-2 font-body text-sm text-oboya-blue-dark focus-visible:outline-2 focus-visible:outline-offset-2 md:hidden",
          tone === "blue" ? "focus-visible:outline-oboya-blue" : "focus-visible:outline-oboya-green"
        )}
      >
        {options.map((o) => (
          <option key={o.id ?? "all"} value={o.id ?? ""}>
            {o.text}
          </option>
        ))}
      </select>
      <span className="hidden shrink-0 font-body text-xs font-semibold uppercase tracking-wider text-oboya-blue-dark/70 md:inline">
        {label}
      </span>
      <div className="hidden flex-wrap gap-2 md:flex">
        {options.map((o) => {
          const active = o.id === value;
          return (
            <button
              key={o.id ?? "all"}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(o.id)}
              className={cn(
                "rounded-md border px-3 py-1.5 font-body text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                tone === "blue" ? "focus-visible:outline-oboya-blue" : "focus-visible:outline-oboya-green",
                active
                  ? tone === "blue" ? "border-oboya-blue bg-oboya-blue text-white" : "border-oboya-green bg-oboya-green text-white"
                  : "border-oboya-blue-dark/20 bg-transparent text-oboya-blue-dark hover:border-oboya-blue-dark/50"
              )}
            >
              {o.text}
            </button>
          );
        })}
      </div>
    </div>
  );
}
