"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { accountRequest, CARD_CLASS, FIELD_CLASS, PRIMARY_BTN } from "@/components/account/company/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Starts Supabase's secure e-mail change (both addresses must confirm). */
export function EmailChangeForm({ email }: { email: string }) {
  const t = useTranslations("account.profile");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function submit() {
    setMsg(null);
    setBusy(true);
    const res = await accountRequest("POST", "/api/account/profile/email", { email: value });
    setBusy(false);
    if (res.ok) {
      setValue("");
      return setMsg({ kind: "ok", text: t("email.sent") });
    }
    const key = res.status === 429 ? "rateLimited" : res.status === 400 ? (res.data.error === "same_email" ? "same_email" : "validation") : "generic";
    setMsg({ kind: "error", text: t(`errors.${key}` as "errors.generic") });
  }

  return (
    <form className={`${CARD_CLASS} space-y-3`} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <h2 className="text-base font-semibold text-oboya-blue-dark">{t("email.title")}</h2>
      <p className="text-sm font-medium text-oboya-blue-dark">{t("email.current", { email })}</p>
      <p className="text-sm text-oboya-blue-dark/70">{t("email.lead")}</p>
      <div className="space-y-1.5">
        <Label htmlFor="profile-new-email">{t("email.new")}</Label>
        <Input id="profile-new-email" type="email" inputMode="email" autoComplete="email" value={value} onChange={(e) => setValue(e.target.value)} maxLength={254} className={FIELD_CLASS} />
      </div>
      <div aria-live="polite" role="status" className="min-h-5 text-sm">
        {msg && <p className={msg.kind === "ok" ? "font-medium text-oboya-green" : "font-medium text-oboya-orange"}>{msg.text}</p>}
      </div>
      <Button type="submit" disabled={busy || !value.trim()} className={`${PRIMARY_BTN} w-full sm:w-auto`}>{busy ? t("email.sending") : t("email.submit")}</Button>
    </form>
  );
}
