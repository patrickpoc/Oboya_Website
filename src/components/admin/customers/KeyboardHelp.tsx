"use client";

import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const SHORTCUTS: Array<{ keys: string[]; label: "search" | "move" | "open" | "preview" | "close" | "help" }> = [
  { keys: ["/"], label: "search" },
  { keys: ["j", "k"], label: "move" },
  { keys: ["Enter"], label: "open" },
  { keys: ["Space"], label: "preview" },
  { keys: ["Esc"], label: "close" },
  { keys: ["?"], label: "help" },
];

export function KeyboardHelp({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("admin.customers.shortcuts");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
        </DialogHeader>
        <dl className="divide-y divide-border/60 text-sm">
          {SHORTCUTS.map((s) => (
            <div key={s.label} className="flex items-center justify-between gap-4 py-2">
              <dt className="text-oboya-blue-dark">{t(s.label)}</dt>
              <dd className="flex gap-1">
                {s.keys.map((k) => (
                  <kbd key={k} className="rounded-md border border-border bg-oboya-soft-white px-1.5 py-0.5 font-mono text-xs text-oboya-blue-dark">
                    {k}
                  </kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
