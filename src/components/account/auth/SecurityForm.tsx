"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Turnstile, TURNSTILE_SITE_KEY } from "./Turnstile";
import { PASSWORD_MIN_LENGTH } from "@/lib/account/password-rules";

export function SecurityForm({ hasPassword = false }: { hasPassword?: boolean }) {
  const t = useTranslations("account");
  const [password, setPassword] = useState("");
  const [current, setCurrent] = useState("");
  const [token, setToken] = useState("");
  const [captchaKey, setCaptchaKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function submit() {
    setError(null);
    setSaved(false);
    if ([...password].length < PASSWORD_MIN_LENGTH) return setError(t("password.errors.tooShort", { min: PASSWORD_MIN_LENGTH }));
    if (hasPassword && !current) return setError(t("password.errors.currentRequired"));
    if (hasPassword && TURNSTILE_SITE_KEY && !token) return setError(t("login.captchaRequired"));
    setBusy(true);
    try {
      const res = await fetch("/api/account/auth/password/change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, ...(hasPassword ? { currentPassword: current, ...(token ? { captchaToken: token } : {}) } : {}) }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; reason?: string };
      if (res.ok) {
        setPassword("");
        setCurrent("");
        return setSaved(true);
      }
      if (hasPassword) {
        setToken("");
        setCaptchaKey((k) => k + 1);
      }
      if (body.error === "current_incorrect" || body.error === "current_required") return setError(t("password.errors.currentIncorrect"));
      if (body.error === "captcha") return setError(t("login.captchaFailed"));
      if (res.status === 429) return setError(t("password.errors.rateLimited"));
      if (body.error === "weakPassword") {
        return setError(body.reason === "breached" ? t("password.errors.breached") : body.reason === "tooLong" ? t("password.errors.tooLong") : t("password.errors.tooShort", { min: PASSWORD_MIN_LENGTH }));
      }
      setError(t("password.errors.generic"));
    } catch {
      setError(t("password.errors.generic"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      {hasPassword && (
        <div className="space-y-1.5">
          <Label htmlFor="sec-current">{t("password.currentPassword")}</Label>
          <Input id="sec-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className="h-11 rounded-lg bg-white px-3 text-base" />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="sec-password">{t("password.newPassword")}</Label>
        <Input id="sec-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-11 rounded-lg bg-white px-3 text-base" />
        <p className="text-xs text-oboya-blue-dark/60">{t("password.hint", { min: PASSWORD_MIN_LENGTH })}</p>
      </div>
      {hasPassword && <Turnstile action="account-password" onToken={(v) => setToken(v ?? "")} resetKey={captchaKey} errorText={t("login.captchaFailed")} />}
      {error && <p role="alert" className="text-sm font-medium text-oboya-orange">{error}</p>}
      {saved && <p role="status" className="text-sm font-medium text-oboya-blue">{t("security.saved")}</p>}
      <Button type="submit" disabled={busy} className="h-11 w-full rounded-full bg-oboya-blue text-white hover:bg-oboya-blue/90">
        {busy ? t("security.saving") : t("security.save")}
      </Button>
    </form>
  );
}
