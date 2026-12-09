"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Link, useRouter } from "@/i18n/navigation";
import { useAccountSummary } from "@/hooks/useAccountSummary";
import { accountRequest, PRIMARY_BTN } from "./api";

export function InviteAccept({ token }: { token: string }) {
  const t = useTranslations("account.invite");
  const router = useRouter();
  const { refresh } = useAccountSummary();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setBusy(true);
    setError(null);
    const res = await accountRequest("POST", "/api/account/team/accept", { token });
    setBusy(false);
    if (res.ok) {
      setDone(true);
      void refresh();
      return;
    }
    const e = res.data.error ?? "";
    if (e === "invite_expired" || e === "invite_used" || e === "invite_mismatch" || e === "invite_invalid") return router.refresh();
    setError(t(`errors.${e in (t.raw("errors") as object) ? e : "generic"}` as "errors.generic"));
  }

  if (done) {
    return (
      <div role="status" className="space-y-3">
        <p className="font-semibold text-oboya-green">{t("success")}</p>
        <Link href="/account/company" className={`${PRIMARY_BTN} inline-flex items-center`}>{t("goCompany")}</Link>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {error && <p role="alert" className="text-sm font-medium text-oboya-orange">{error}</p>}
      <Button type="button" disabled={busy} onClick={() => void accept()} className={`${PRIMARY_BTN} w-full sm:w-auto`}>{busy ? t("accepting") : t("accept")}</Button>
    </div>
  );
}
