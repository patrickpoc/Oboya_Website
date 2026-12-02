"use client";

import { useEffect, useState } from "react";
import { availableRegions, regionLabel, REGION_IDS, type RegionId } from "@/lib/regions";
import { cn } from "@/lib/utils";

/** Region filter state synced with `?region=` (read after mount, unknown ids ignored). */
export function useRegionFilter(items: { regions?: unknown }[]) {
  const available = availableRegions(items);
  const key = available.join(",");
  const [region, setRegion] = useState<RegionId | null>(null);

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("region");
    const match = REGION_IDS.find((id) => id === param && key.split(",").includes(id));
    if (match) setRegion(match); // eslint-disable-line react-hooks/set-state-in-effect
  }, [key]);

  const selectRegion = (next: RegionId | null) => {
    setRegion(next);
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("region", next);
    else url.searchParams.delete("region");
    window.history.replaceState(null, "", url);
  };

  return { available, region: region && available.includes(region) ? region : null, selectRegion };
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
  if (available.length === 0) return null;
  const options: { id: RegionId | null; text: string }[] = [
    { id: null, text: allLabel },
    ...available.map((id) => ({ id, text: regionLabel(id, locale) })),
  ];
  return (
    <div role="group" aria-label={label} className={cn("mb-8 flex flex-wrap items-center gap-2 md:mb-10", className)}>
      <span className="mr-1 font-body text-[0.8125rem] font-semibold text-oboya-blue-dark md:text-sm">{label}</span>
      {options.map((o) => {
        const active = o.id === value;
        return (
          <button
            key={o.id ?? "all"}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.id)}
            className={cn(
              "rounded-full px-3.5 py-1.5 font-body text-[0.8125rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 md:text-sm",
              tone === "blue" ? "focus-visible:outline-oboya-blue" : "focus-visible:outline-oboya-green",
              active
                ? tone === "blue" ? "bg-oboya-blue text-white" : "bg-oboya-green text-white"
                : tone === "blue" ? "bg-white text-oboya-blue hover:bg-oboya-blue/10" : "bg-white text-oboya-green hover:bg-oboya-green/15"
            )}
          >
            {o.text}
          </button>
        );
      })}
    </div>
  );
}
