"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { SUBTITLE_CLASS } from "@/components/ui/typography";

export default function AccountError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("account.errorPage");
  useEffect(() => {
    console.error("[account]", error.digest ?? error.message);
  }, [error]);
  return (
    <div role="alert" className="rounded-2xl border border-border/60 bg-white p-6 text-center shadow-[var(--shadow-card)]">
      <h1 className={`${SUBTITLE_CLASS} text-oboya-blue-dark`}>{t("title")}</h1>
      <p className="mt-2 text-sm text-oboya-blue-dark/70">{t("body")}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Button type="button" onClick={reset} className="h-11 rounded-full bg-oboya-blue px-5 text-white hover:bg-oboya-blue-dark">{t("retry")}</Button>
        <Link href="/account" className="inline-flex h-11 items-center rounded-full border border-border bg-white px-5 text-sm font-medium text-oboya-blue-dark hover:bg-oboya-soft-white">{t("home")}</Link>
      </div>
    </div>
  );
}
