"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export interface ProductTab {
  id: string;
  label: string;
  content: ReactNode;
}

/**
 * Tabs from md up, accordion below. A single panel per tab is rendered and CSS
 * decides what is visible, so ids (and #hash links) stay unique.
 */
export function ProductDetailTabs({ tabs }: { tabs: ProductTab[] }) {
  const t = useTranslations("shop");
  const [active, setActive] = useState<string | null>(null);
  const [open, setOpen] = useState<string[] | null>(null);

  const current = tabs.find((tab) => tab.id === active)?.id ?? tabs[0]?.id;
  const openIds = open ?? (current ? [current] : []);

  const tabIds = tabs.map((tab) => tab.id).join("|");
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (!hash || !tabIds.split("|").includes(hash)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- follow #hash on first client render
    setActive(hash);
    setOpen([hash]);
  }, [tabIds]);

  if (tabs.length === 0) return null;

  const select = (id: string) => {
    setActive(id);
    window.history.replaceState(window.history.state, "", `#${id}`);
  };

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const last = tabs.length - 1;
    const next =
      event.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : event.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
      : event.key === "Home" ? 0
      : event.key === "End" ? last
      : null;
    if (next === null) return;
    event.preventDefault();
    select(tabs[next].id);
    document.getElementById(`tab-${tabs[next].id}`)?.focus();
  };

  return (
    <div className="mt-10 border-t border-border/60 md:pt-2">
      <div
        role="tablist"
        aria-label={t("pdp.tabsLabel")}
        className="-mx-1 hidden gap-6 overflow-x-auto px-1 md:flex"
      >
        {tabs.map((tab, index) => {
          const selected = tab.id === current;
          return (
            <a
              key={tab.id}
              id={`tab-${tab.id}`}
              href={`#${tab.id}`}
              role="tab"
              aria-selected={selected}
              aria-controls={tab.id}
              tabIndex={selected ? 0 : -1}
              onClick={(event) => {
                event.preventDefault();
                select(tab.id);
              }}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center border-b-2 px-1 text-sm font-semibold whitespace-nowrap transition-colors",
                selected
                  ? "border-oboya-green text-oboya-blue-dark"
                  : "border-transparent text-oboya-blue-dark/60 hover:text-oboya-blue-dark"
              )}
            >
              {tab.label}
            </a>
          );
        })}
      </div>

      {tabs.map((tab) => {
        const isOpen = openIds.includes(tab.id);
        const selected = tab.id === current;
        return (
          <section
            key={tab.id}
            id={tab.id}
            role="tabpanel"
            aria-labelledby={`tab-${tab.id}`}
            className="scroll-mt-40 border-b border-border/60 md:border-b-0"
          >
            <h2 className="md:hidden">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`panel-${tab.id}`}
                onClick={() =>
                  setOpen(isOpen ? openIds.filter((id) => id !== tab.id) : [...openIds, tab.id])
                }
                className="flex min-h-12 w-full items-center justify-between gap-3 text-left text-base font-semibold text-oboya-blue-dark"
              >
                {tab.label}
                <ChevronDown
                  aria-hidden
                  className={cn("size-5 shrink-0 transition-transform", isOpen && "rotate-180")}
                />
              </button>
            </h2>
            <div
              id={`panel-${tab.id}`}
              className={cn(
                "min-w-0 pb-6 md:pt-6",
                isOpen ? "block" : "hidden",
                selected ? "md:block" : "md:hidden"
              )}
            >
              {tab.content}
            </div>
          </section>
        );
      })}
    </div>
  );
}
