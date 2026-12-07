"use client";

import { LayoutGrid, List } from "lucide-react";
import { useTranslations } from "next-intl";
import { useShop } from "@/contexts/ShopContext";
import { cn } from "@/lib/utils";

export function ViewSwitcher({ className }: { className?: string }) {
  const t = useTranslations("shop");
  const { viewMode, setViewMode } = useShop();

  return (
    <div className={cn("flex flex-col", className)}>
      <span className="mb-1.5 block text-xs font-medium text-muted-foreground">
        {t("viewMode")}
      </span>
      <div className="flex h-11 rounded-lg border border-border bg-white p-0.5 shadow-sm">
        <button
          type="button"
          onClick={() => setViewMode("grid")}
          className={cn(
            "flex min-w-10 flex-1 items-center justify-center rounded-md transition-colors",
            viewMode === "grid"
              ? "bg-oboya-green/10 text-oboya-blue-dark"
              : "text-muted-foreground hover:text-oboya-blue-dark"
          )}
          aria-label={t("viewGrid")}
          aria-pressed={viewMode === "grid"}
        >
          <LayoutGrid className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => setViewMode("list")}
          className={cn(
            "flex min-w-10 flex-1 items-center justify-center rounded-md transition-colors",
            viewMode === "list"
              ? "bg-oboya-green/10 text-oboya-blue-dark"
              : "text-muted-foreground hover:text-oboya-blue-dark"
          )}
          aria-label={t("viewList")}
          aria-pressed={viewMode === "list"}
        >
          <List className="size-4" />
        </button>
      </div>
    </div>
  );
}
