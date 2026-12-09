"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { accountRequest, CARD_CLASS, PRIMARY_BTN } from "@/components/account/company/api";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useRouter } from "@/i18n/navigation";

/** Marketing opt-in: separate, unticked by default; the server stores timestamp + notice version. */
export function MarketingConsent({ granted, since, version }: { granted: boolean; since: string | null; version: string | null }) {
  const t = useTranslations("account.privacy.consent");
  const router = useRouter();
  const [value, setValue] = useState(granted);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function save() {
    setBusy(true);
    setMsg(null);
    const res = await accountRequest("POST", "/api/account/consents", { kind: "marketing", granted: value });
    setBusy(false);
    setMsg(res.ok ? { kind: "ok", text: t("saved") } : { kind: "error", text: t("error") });
    if (res.ok) router.refresh();
  }

  return (
    <section className={`${CARD_CLASS} space-y-3`} aria-labelledby="priv-consent">
      <h2 id="priv-consent" className="text-base font-semibold text-oboya-blue-dark">{t("title")}</h2>
      <p className="text-sm text-oboya-blue-dark/70">{t("lead")}</p>
      <label className="flex min-h-11 cursor-pointer items-start gap-3">
        <Checkbox checked={value} onCheckedChange={(v) => setValue(v === true)} className="mt-1" />
        <span>
          <span className="block text-sm font-medium text-oboya-blue-dark">{t("marketing")}</span>
          <span className="block text-xs text-oboya-blue-dark/60">{t("marketingHint")}</span>
        </span>
      </label>
      <p className="text-xs text-oboya-blue-dark/60">{granted && since && version ? t("since", { date: since, version }) : t("off")}</p>
      <div aria-live="polite" role="status" className="min-h-5 text-sm">
        {msg && <p className={msg.kind === "ok" ? "font-medium text-oboya-green" : "font-medium text-oboya-orange"}>{msg.text}</p>}
      </div>
      <Button type="button" disabled={busy || value === granted} onClick={() => void save()} className={`${PRIMARY_BTN} w-full sm:w-auto`}>
        {busy ? t("saving") : t("save")}
      </Button>
    </section>
  );
}
