import type { ReactNode } from "react";

export interface ProductTab {
  id: string;
  label: string;
  content: ReactNode;
}

/** Section title styled like an active tab: label with a green underline over a hairline. */
export const PDP_SECTION_HEADING =
  "inline-flex min-h-11 items-center border-b-2 border-oboya-green px-1 text-sm font-semibold whitespace-nowrap text-oboya-blue-dark";

/** PDP content blocks stacked in order (Description, Specifications, Downloads, Related…). */
export function ProductDetailTabs({ tabs }: { tabs: ProductTab[] }) {
  if (tabs.length === 0) return null;
  return (
    <div className="mt-10">
      {tabs.map((tab) => (
        <section
          key={tab.id}
          id={tab.id}
          aria-labelledby={`${tab.id}-heading`}
          className="mt-10 scroll-mt-64 border-t border-border/60 first:mt-0"
        >
          <h2 id={`${tab.id}-heading`} className={PDP_SECTION_HEADING}>
            {tab.label}
          </h2>
          <div className="min-w-0 pt-6">{tab.content}</div>
        </section>
      ))}
    </div>
  );
}
