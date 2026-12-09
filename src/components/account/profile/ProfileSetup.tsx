"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Circle, X } from "lucide-react";
import { useTranslations } from "next-intl";
import NextLink from "next/link";
import { PasswordField } from "@/components/account/auth/PasswordField";
import { accountRequest, CARD_CLASS, PRIMARY_BTN } from "@/components/account/company/api";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { useAccountSummary } from "@/hooks/useAccountSummary";
import { PASSWORD_MIN_LENGTH } from "@/lib/account/password-rules";
import type { Completeness } from "@/lib/account/types";

const PERSONAL = ["fullName", "phone"];

/** "Finish your registration" card shown on /account/profile?setup=1 right after the e-mail code. */
export function ProfileSetup({
  hasPassword, passwordEnabled, showCompany, continueHref, continueIsShop,
}: { hasPassword: boolean; passwordEnabled: boolean; showCompany: boolean; continueHref: string; continueIsShop: boolean }) {
  const t = useTranslations("account");
  const { summary } = useAccountSummary();
  const [pwDone, setPwDone] = useState(hasPassword || !passwordEnabled);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<Completeness["missing"] | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const load = useCallback(() => {
    fetch("/api/account/me", { cache: "no-store", credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { completeness?: Completeness } | null) => d?.completeness && setMissing(d.completeness.missing))
      .catch(() => undefined);
  }, []);
  // The profile form below refreshes the account summary after each save: re-read what is still missing.
  useEffect(load, [load, summary]);

  async function savePassword() {
    setError(null);
    if ([...password].length < PASSWORD_MIN_LENGTH) return setError(t("password.errors.tooShort", { min: PASSWORD_MIN_LENGTH }));
    setBusy(true);
    const res = await accountRequest<{ reason?: string }>("POST", "/api/account/auth/password/change", { password });
    setBusy(false);
    if (res.ok) {
      setPassword("");
      return setPwDone(true);
    }
    if (res.status === 429) return setError(t("password.errors.rateLimited"));
    if (res.data.error === "reauth_required") return setError(t("login.errors.reauth"));
    if (res.data.error === "weakPassword") {
      const r = res.data.reason;
      return setError(r === "breached" ? t("password.errors.breached") : r === "tooLong" ? t("password.errors.tooLong") : t("password.errors.tooShort", { min: PASSWORD_MIN_LENGTH }));
    }
    setError(t("password.errors.generic"));
  }

  const personalDone = missing ? !missing.some((m) => PERSONAL.includes(m)) : false;
  const companyDone = missing ? !missing.some((m) => !PERSONAL.includes(m) && m !== "country") : false;
  const steps = [
    ...(passwordEnabled ? [{ key: "password", done: pwDone }] : []),
    { key: "personal", done: personalDone },
    ...(showCompany ? [{ key: "company", done: companyDone }] : []),
  ];
  const doneCount = steps.filter((s) => s.done).length;
  if (dismissed) return null;

  return (
    <section aria-labelledby="setup-title" className={`${CARD_CLASS} space-y-4 border-oboya-blue/30 bg-oboya-soft-white`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="setup-title" className="text-lg font-semibold text-oboya-blue-dark">{t("setup.title")}</h2>
          <p className="mt-1 text-sm text-oboya-blue-dark/70">{t("setup.lead")}</p>
        </div>
        {pwDone && (
          <button type="button" aria-label={t("setup.dismiss")} onClick={() => setDismissed(true)} className="flex size-11 shrink-0 items-center justify-center rounded-full text-oboya-blue-dark hover:bg-white">
            <X className="size-5" aria-hidden />
          </button>
        )}
      </div>

      <div>
        <p className="text-xs font-medium text-oboya-blue-dark/70">{t("setup.progress", { done: doneCount, total: steps.length })}</p>
        <div role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={doneCount} className="mt-1 h-2 overflow-hidden rounded-full bg-white">
          <div className="h-full bg-oboya-green transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
        </div>
        <ul className="mt-3 space-y-1.5 text-sm text-oboya-blue-dark">
          {steps.map((s) => (
            <li key={s.key} className="flex items-center gap-2">
              {s.done ? <Check className="size-4 text-oboya-green" aria-hidden /> : <Circle className="size-4 text-oboya-blue-dark/40" aria-hidden />}
              <span>{t(`setup.steps.${s.key}`)}</span>
              <span className="sr-only">{t(s.done ? "setup.done" : "setup.todo")}</span>
            </li>
          ))}
        </ul>
      </div>

      {passwordEnabled && !pwDone && (
        <form className="space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); void savePassword(); }}>
          <PasswordField id="setup-password" label={t("setup.passwordLabel")} value={password} onChange={setPassword} autoComplete="new-password">
            <p className="text-xs text-oboya-blue-dark/60">{t("password.hint", { min: PASSWORD_MIN_LENGTH })}</p>
          </PasswordField>
          {error && <p role="alert" className="text-sm font-medium text-oboya-orange">{error}</p>}
          <Button type="submit" disabled={busy} className={`${PRIMARY_BTN} w-full sm:w-auto`}>{busy ? t("security.saving") : t("setup.savePassword")}</Button>
        </form>
      )}

      {pwDone && (
        <div className="space-y-2">
          <p role="status" className="text-sm font-medium text-oboya-green">{t("setup.success")}</p>
          <div className="flex flex-col gap-1 sm:flex-row sm:gap-6">
            {showCompany && !companyDone && (
              <Link href="/account/company" className="inline-flex min-h-11 items-center text-sm font-medium text-oboya-blue underline-offset-4 hover:underline">{t("setup.companyCta")}</Link>
            )}
            <NextLink href={continueHref} className="inline-flex min-h-11 items-center text-sm font-medium text-oboya-blue underline-offset-4 hover:underline">
              {t(continueIsShop ? "setup.continueShopping" : "setup.back")}
            </NextLink>
          </div>
        </div>
      )}
    </section>
  );
}
