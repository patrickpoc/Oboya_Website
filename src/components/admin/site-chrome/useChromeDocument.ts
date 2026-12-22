"use client";

import { showStaleDocumentToast } from "@/components/admin/stale-document-toast";
import { isStaleResponse } from "@/lib/cms/stale-document";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { usePendingApprovalNotice } from "@/components/admin/approvals/use-pending-approval-notice";
import { withoutApprovalMeta } from "@/lib/cms/approvals/client";

/** Strict load (forEdit=1) and save of a header/footer settings document. */
export function useChromeDocument<T>(endpoint: string, ns: "admin.website.header" | "admin.website.footer") {
  const t = useTranslations(ns);
  const tCommon = useTranslations("admin.common");
  const [settings, setSettings] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const notifyPending = usePendingApprovalNotice();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await fetch(`${endpoint}?forEdit=1`, { cache: "no-store" });
      if (!res.ok) throw new Error(tCommon("loadFailed"));
      setSettings(await res.json());
    } catch {
      setLoadFailed(true);
      toast.error(t("loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [endpoint, t, tCommon]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount; the loader sets loading state before awaiting the API
    void load();
  }, [load]);

  const save = async () => {
    if (!settings || saving) return;
    setSaving(true);
    try {
      const res = await fetch(endpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...settings, baseUpdatedAt: (settings as { updatedAt?: string }).updatedAt || undefined }),
      });
      const data = await res.json().catch(() => null);
      if (res.status === 400 && data?.fields) {
        toast.error(`${t("invalidFields")} ${(data.fields as string[]).slice(0, 8).join(", ")}`);
        return;
      }
      if (isStaleResponse(res, data)) {
        showStaleDocumentToast(tCommon("staleDocument"), tCommon("reload"));
        return;
      }
      if (!res.ok) throw new Error(tCommon("saveFailed"));
      if (data) setSettings(withoutApprovalMeta(data) as T);
      if (!notifyPending(data)) toast.success(t("saved"));
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  return { settings, setSettings, loading, loadFailed, load, save, saving };
}
