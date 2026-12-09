"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Lock, StickyNote, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Can } from "@/components/admin/permissions/Can";
import { EmptyState, EntityAvatar, ErrorState, ListSkeleton } from "@/components/admin/common";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAdmin } from "@/contexts/AdminContext";
import type { AdminCustomerNote } from "@/lib/cms/customers/types";
import { apiJson, cardClass, useCustomerSection, useFormatters } from "../shared";

export function NotesTab({ companyId }: { companyId: string }) {
  const t = useTranslations("admin.customers.detail.notes");
  const tCommon = useTranslations("admin.common");
  const { can } = useAdmin();
  const canDeleteAny = can("customers", "delete");
  const canCreate = can("customers", "create");
  const { dateTime } = useFormatters();
  const section = useCustomerSection<{ notes: AdminCustomerNote[] }>(`/api/cms/customers/${companyId}/notes`);
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);

  const add = async () => {
    if (!body.trim()) return;
    setSaving(true);
    try {
      const data = await apiJson<{ note: AdminCustomerNote }>(`/api/cms/customers/${companyId}/notes`, { method: "POST", body: JSON.stringify({ body: body.trim() }) });
      section.setData((prev) => ({ notes: [data.note, ...(prev?.notes ?? [])] }));
      setBody("");
      toast.success(t("added"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("addFailed"));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (note: AdminCustomerNote) => {
    if (!confirm(t("deleteConfirm"))) return;
    try {
      await apiJson(`/api/cms/customers/${companyId}/notes/${note.id}`, { method: "DELETE" });
      section.setData((prev) => ({ notes: (prev?.notes ?? []).filter((n) => n.id !== note.id) }));
      toast.success(t("deleted"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tCommon("deleteFailed"));
    }
  };

  return (
    <section className={`${cardClass} p-5`}>
      <header className="mb-4">
        <h2 className="text-sm font-semibold text-oboya-blue-dark">{t("title")}</h2>
        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground"><Lock className="size-3" /> {t("hint")}</p>
      </header>

      <Can module="customers" action="create">
        <form
          className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} rows={2} placeholder={t("placeholder")} className="min-h-11 flex-1 resize-y bg-white text-sm" />
          <Button type="submit" disabled={!body.trim() || saving} className="h-11 rounded-full bg-oboya-green hover:bg-oboya-green/90 sm:h-10">
            {saving ? tCommon("saving") : t("add")}
          </Button>
        </form>
      </Can>

      {section.loading ? (
        <ListSkeleton rows={2} />
      ) : section.error || !section.data ? (
        <ErrorState message={section.error ?? undefined} onRetry={section.reload} />
      ) : section.data.notes.length === 0 ? (
        <EmptyState icon={StickyNote} title={t("empty")} />
      ) : (
        <ul className="space-y-3">
          {section.data.notes.map((note) => (
            <li key={note.id} className="flex gap-3 rounded-xl bg-oboya-yellow-light/20 p-4">
              <EntityAvatar name={note.authorLabel ?? "?"} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-medium text-oboya-blue-dark">{note.authorLabel ?? "—"}</span>
                  <time dateTime={note.createdAt}>{dateTime(note.createdAt)}</time>
                  {(canDeleteAny || (note.mine && canCreate)) ? (
                    <button type="button" aria-label={tCommon("delete")} title={tCommon("delete")} onClick={() => void remove(note)} className="ml-auto inline-flex size-7 items-center justify-center rounded-md text-oboya-blue-dark/50 hover:bg-white hover:text-oboya-orange">
                      <Trash2 className="size-3.5" />
                    </button>
                  ) : null}
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-oboya-blue-dark">{note.body}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
