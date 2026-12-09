"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { CARD_CLASS } from "@/components/account/company/api";

/** Collapsed section that opens itself when the URL hash is #privacy (links from emails and the privacy notice). */
export function PrivacyDetails({ summary, hint, children }: { summary: string; hint: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const open = () => {
      if (window.location.hash !== "#privacy" || !ref.current) return;
      ref.current.open = true;
      ref.current.scrollIntoView({ block: "start" });
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  return (
    <details ref={ref} id="privacy" className={`${CARD_CLASS} group scroll-mt-40`}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block text-base font-semibold text-oboya-blue-dark">{summary}</span>
          <span className="block text-sm text-oboya-blue-dark/70">{hint}</span>
        </span>
        <ChevronDown className="size-5 shrink-0 text-oboya-blue-dark/60 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="mt-4 space-y-5">{children}</div>
    </details>
  );
}
