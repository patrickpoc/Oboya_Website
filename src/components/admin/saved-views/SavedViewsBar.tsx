"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Bookmark, Plus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SavedView, SavedViewScope } from "@/lib/cms/saved-views";
import { cn } from "@/lib/utils";

export type BuiltinView = { id: string; label: string; filters: Record<string, string> };

type Props = {
  scope: SavedViewScope;
  builtin: BuiltinView[];
  /** Id of the active built-in or saved view, or null when the current filters match none. */
  activeId: string | null;
  onSelect: (view: { id: string; filters: Record<string, unknown>; columns?: string[]; sort?: string | null }) => void;
  /** Snapshot of what should be saved when the user clicks "Save view". */
  current: () => { filters: Record<string, unknown>; columns: string[]; sort: string | null };
  canShare: boolean;
};

const chipClass = (active: boolean) =>
  cn(
    "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
    active
      ? "border-oboya-blue bg-oboya-blue text-white"
      : "border-border/70 bg-white text-oboya-blue-dark hover:border-oboya-blue/50"
  );

/** Built-in views (code) + personal/shared views from /api/cms/saved-views, as a scrollable chip row. */
export function SavedViewsBar({ scope, builtin, activeId, onSelect, current, canShare }: Props) {
  const t = useTranslations("admin.customers.views");
  const tCommon = useTranslations("admin.common");
  const [views, setViews] = useState<SavedView[]>([]);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [shared, setShared] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/cms/saved-views?scope=${scope}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { views?: SavedView[] };
      setViews(data.views ?? []);
    } catch {
      /* optional feature: keep the built-in views */
    }
  }, [scope]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount; state is set in the resolved callback
    void load();
  }, [load]);

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    try {
      const res = await fetch("/api/cms/saved-views", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, name: trimmed, shared: canShare && shared, ...current() }),
      });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { view: SavedView };
      setViews((prev) => [...prev, data.view].sort((a, b) => a.name.localeCompare(b.name)));
      onSelect(data.view);
      toast.success(t("saved"));
      setOpen(false);
      setName("");
      setShared(false);
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (view: SavedView) => {
    if (!confirm(t("deleteConfirm", { name: view.name }))) return;
    const res = await fetch(`/api/cms/saved-views/${view.id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error(tCommon("deleteFailed"));
      return;
    }
    setViews((prev) => prev.filter((v) => v.id !== view.id));
    toast.success(t("deleted"));
  };

  return (
    <div className="flex items-center gap-2">
      <span className="hidden shrink-0 text-xs font-medium text-muted-foreground sm:inline">{t("label")}</span>
      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:thin]">
        {builtin.map((view) => (
          <button
            key={view.id}
            type="button"
            className={chipClass(activeId === view.id)}
            onClick={() => onSelect({ id: view.id, filters: view.filters })}
          >
            {view.label}
          </button>
        ))}
        {views.map((view) => {
          const active = activeId === view.id;
          return (
            <span key={view.id} className={cn(chipClass(active), "pr-1")}>
              <button type="button" className="inline-flex items-center gap-1.5" onClick={() => onSelect(view)}>
                <Bookmark className="size-3" />
                <span className="max-w-40 truncate">{view.name}</span>
                {view.shared ? <Users className="size-3 opacity-70" aria-label={t("sharedBadge")} /> : null}
              </button>
              {view.mine ? (
                <button
                  type="button"
                  aria-label={t("delete")}
                  onClick={() => void remove(view)}
                  className={cn(
                    "ml-0.5 inline-flex size-5 items-center justify-center rounded-full",
                    active ? "hover:bg-white/20" : "text-muted-foreground hover:bg-muted"
                  )}
                >
                  <Trash2 className="size-3" />
                </button>
              ) : null}
            </span>
          );
        })}
        <button type="button" className={cn(chipClass(false), "border-dashed")} onClick={() => setOpen(true)}>
          <Plus className="size-3" />
          {t("save")}
        </button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("saveTitle")}</DialogTitle>
            <DialogDescription>{t("saveDescription")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="saved-view-name">{t("name")}</Label>
              <Input
                id="saved-view-name"
                value={name}
                maxLength={80}
                placeholder={t("namePlaceholder")}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void save();
                }}
                autoFocus
              />
            </div>
            {canShare ? (
              <label className="flex items-center gap-2 text-sm text-oboya-blue-dark">
                <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
                {t("shared")}
              </label>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" className="rounded-full" onClick={() => setOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button className="rounded-full bg-oboya-green hover:bg-oboya-green/90" disabled={saving || !name.trim()} onClick={() => void save()}>
              {saving ? tCommon("saving") : tCommon("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
