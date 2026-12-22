"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CARD_CLASS, PRIMARY_BTN } from "@/components/account/company/api";
import { Button } from "@/components/ui/button";

/** Downloads the JSON export (POST + blob so the once-a-day quota cannot be burned cross-site). */
export function ExportData() {
  const t = useTranslations("account.privacy.export");
  const tErr = useTranslations("account.apiErrors");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function download() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/account/privacy/export", { method: "POST", credentials: "same-origin" });
      if (!res.ok) {
        const code = ((await res.json().catch(() => ({}))) as { error?: string }).error;
        const mapped = code === "export_limit" || code === "staff_account" || code === "no_profile" ? tErr(code) : null;
        return setMsg({ kind: "error", text: mapped ?? (res.status === 429 ? t("limit") : t("error")) });
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "oboya-account-export.json";
      a.click();
      URL.revokeObjectURL(url);
      setMsg({ kind: "ok", text: t("done") });
    } catch {
      setMsg({ kind: "error", text: t("error") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${CARD_CLASS} space-y-3`} aria-labelledby="priv-export">
      <h2 id="priv-export" className="text-base font-semibold text-oboya-blue-dark">{t("title")}</h2>
      <p className="text-sm text-oboya-blue-dark/70">{t("lead")}</p>
      <div aria-live="polite" role="status" className="min-h-5 text-sm">
        {msg && <p className={msg.kind === "ok" ? "font-medium text-oboya-blue" : "font-medium text-oboya-orange"}>{msg.text}</p>}
      </div>
      <Button type="button" disabled={busy} onClick={() => void download()} className={`${PRIMARY_BTN} w-full sm:w-auto`}>
        {busy ? t("preparing") : t("button")}
      </Button>
    </section>
  );
}
