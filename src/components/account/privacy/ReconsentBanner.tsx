"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { accountRequest } from "@/components/account/company/api";
import { Button } from "@/components/ui/button";
import { Link, useRouter } from "@/i18n/navigation";

/** Shown in the portal shell while the stored privacy notice version is older than the current one. */
export function ReconsentBanner({ version }: { version: string }) {
  const t = useTranslations("account.reconsent");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function accept() {
    setBusy(true);
    setError(false);
    const res = await accountRequest("POST", "/api/account/consents", { kind: "privacy" });
    setBusy(false);
    if (res.ok) router.refresh();
    else setError(true);
  }

  return (
    <div role="region" aria-label={t("title")} className="border-b border-oboya-yellow-dark/30 bg-oboya-yellow-light/40">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm text-oboya-blue-dark">
          <p className="font-semibold">{t("title")}</p>
          <p>{t("body", { version })}</p>
          {error && <p role="alert" className="font-medium text-oboya-orange">{t("error")}</p>}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:shrink-0">
          <Link href="/privacy" className="inline-flex h-11 items-center justify-center rounded-full border border-oboya-blue px-5 text-sm font-medium text-oboya-blue">{t("review")}</Link>
          <Button type="button" disabled={busy} onClick={() => void accept()} className="h-11 rounded-full bg-oboya-blue px-6 text-white hover:bg-oboya-blue-dark">
            {busy ? t("accepting") : t("accept")}
          </Button>
        </div>
      </div>
    </div>
  );
}
