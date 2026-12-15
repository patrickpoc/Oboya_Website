"use client";

import { useEffect } from "react";
import { Printer } from "lucide-react";

export function PrintButton({ label }: { label: string }) {
  useEffect(() => {
    const timer = window.setTimeout(() => window.print(), 600);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-oboya-blue px-4 text-sm font-medium text-white hover:bg-oboya-blue-dark print:hidden"
    >
      <Printer className="size-4" aria-hidden />
      {label}
    </button>
  );
}
