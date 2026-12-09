"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { accountRequest, CARD_CLASS, FIELD_CLASS, SECONDARY_BTN } from "@/components/account/company/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Account deletion: retention explained, e-mail typed to confirm; the server also requires a recent sign-in. */
export function DeleteAccount({ email }: { email: string }) {
  const t = useTranslations("account.privacy.delete");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function remove() {
    setBusy(true);
    setError(null);
    const res = await accountRequest("POST", "/api/account/privacy/delete", { email: typed });
    setBusy(false);
    if (res.ok) {
      setDone(true);
      return void window.location.replace("/");
    }
    setError(res.data.error ?? (res.status === 429 ? "rateLimited" : "generic"));
  }

  /** A fresh sign-in is needed: end this session, then go to login and come back here. */
  async function reauth() {
    await accountRequest("POST", "/api/account/auth/logout");
    window.location.replace(`/${locale}/account/login?next=${encodeURIComponent(`/${locale}/account/privacy`)}`);
  }

  const errorKey = error && ["email_mismatch", "reauth_required", "last_owner", "rateLimited"].includes(error) ? error : "generic";
  return (
    <section className={`${CARD_CLASS} space-y-3 border-oboya-orange/40`} aria-labelledby="priv-delete">
      <h2 id="priv-delete" className="text-base font-semibold text-oboya-blue-dark">{t("title")}</h2>
      <p className="text-sm text-oboya-blue-dark/80">{t("lead")}</p>
      <p className="text-sm text-oboya-blue-dark/70">{t("retention")}</p>
      {done && <p role="status" className="text-sm font-medium text-oboya-green">{t("done")}</p>}
      {!open ? (
        <Button type="button" variant="outline" className={`${SECONDARY_BTN} w-full border-oboya-orange text-oboya-orange hover:bg-oboya-orange/10 sm:w-auto`} onClick={() => setOpen(true)}>
          {t("button")}
        </Button>
      ) : (
        <form className="space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); void remove(); }}>
          <div className="space-y-1.5">
            <Label htmlFor="priv-delete-email">{t("confirmLabel", { email })}</Label>
            <Input id="priv-delete-email" type="email" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} className={FIELD_CLASS} />
          </div>
          {error && (
            <div role="alert" className="space-y-1 text-sm font-medium text-oboya-orange">
              <p>{t(`errors.${errorKey}` as "errors.generic")}</p>
              {error === "reauth_required" && <button type="button" onClick={() => void reauth()} className="inline-flex min-h-11 items-center underline">{t("reauth")}</button>}
            </div>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" disabled={busy || typed.trim().toLowerCase() !== email.toLowerCase()} className="h-11 rounded-full bg-oboya-orange px-6 text-white hover:bg-oboya-orange/90">
              {busy ? t("deleting") : t("confirm")}
            </Button>
            <Button type="button" variant="outline" className={SECONDARY_BTN} onClick={() => { setOpen(false); setTyped(""); setError(null); }}>{t("cancel")}</Button>
          </div>
        </form>
      )}
    </section>
  );
}
