"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BODY_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { Link } from "@/i18n/navigation";
import { WORLD_COUNTRIES } from "@/lib/contact/world-countries";
import { isValidEmail } from "@/lib/security/email";
import { PASSWORD_MIN_LENGTH } from "@/lib/account/password-rules";
import { Turnstile, TURNSTILE_SITE_KEY } from "./Turnstile";

type Mode = "signIn" | "signUp" | "reset";
const FIELD = "h-11 rounded-lg bg-white px-3 text-base";
const BTN = "h-11 w-full rounded-full bg-oboya-blue text-white hover:bg-oboya-blue/90";
const LINK = "min-h-11 text-sm text-oboya-blue underline";
const DEFAULT_COUNTRY: Record<string, string> = { "pt-BR": "BR", "zh-CN": "CN", es: "ES", en: "US" };

export function PasswordForm({ next }: { next: string }) {
  const t = useTranslations("account.password");
  const locale = useLocale();
  const [mode, setMode] = useState<Mode>("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [country, setCountry] = useState(DEFAULT_COUNTRY[locale] ?? "US");
  const [token, setToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<"confirm" | "reset" | null>(null);

  async function submit() {
    setError(null);
    const addr = email.trim().toLowerCase();
    if (!isValidEmail(addr)) return setError(t("errors.email"));
    if (mode === "signUp" && [...password].length < PASSWORD_MIN_LENGTH) return setError(t("errors.tooShort", { min: PASSWORD_MIN_LENGTH }));
    if (TURNSTILE_SITE_KEY && !token) return setError(t("errors.captcha"));
    setBusy(true);
    try {
      const path = mode === "signIn" ? "sign-in" : mode === "signUp" ? "sign-up" : "reset";
      const res = await fetch(`/api/account/auth/password/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: addr, password, locale, country, ...(token ? { captchaToken: token } : {}) }),
      });
      const body = (await res.json().catch(() => ({}))) as { confirm?: boolean; error?: string; reason?: string };
      if (res.ok) {
        if (mode === "reset") return setDone("reset");
        if (body.confirm) return setDone("confirm");
        window.location.replace(next);
        return;
      }
      if (res.status === 409) return void window.location.replace(`/${locale}/account/login?error=staff_account`);
      if (res.status === 429) return setError(t("errors.rateLimited"));
      if (body.error === "weakPassword") {
        return setError(body.reason === "breached" ? t("errors.breached") : body.reason === "tooLong" ? t("errors.tooLong") : t("errors.tooShort", { min: PASSWORD_MIN_LENGTH }));
      }
      setError(res.status === 401 ? t("errors.invalid") : t("errors.generic"));
    } catch {
      setError(t("errors.generic"));
    } finally {
      setToken(null);
      setCaptchaKey((k) => k + 1);
      setBusy(false);
    }
  }

  const card = "mx-auto w-full max-w-md rounded-2xl border border-border/60 bg-white p-5 shadow-[var(--shadow-card)] sm:p-8";
  if (done) {
    return (
      <div className={`${card} space-y-4`}>
        <h1 className={`${TITLE_CLASS} text-oboya-blue-dark`}>{t("confirmTitle")}</h1>
        <p role="status" className={`${BODY_CLASS} text-oboya-blue-dark/80`}>{done === "reset" ? t("resetSent") : t("confirmBody")}</p>
      </div>
    );
  }
  const title = mode === "signIn" ? t("title") : mode === "signUp" ? t("signUpTitle") : t("resetTitle");

  return (
    <form className={`${card} space-y-4`} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <h1 className={`${TITLE_CLASS} text-oboya-blue-dark`}>{title}</h1>
      <p className={`${BODY_CLASS} text-oboya-blue-dark/80`}>{t("lead")}</p>
      {mode === "signUp" && (
        <div className="space-y-1.5">
          <Label htmlFor="pw-country">{t("country")}</Label>
          <select id="pw-country" value={country} onChange={(e) => setCountry(e.target.value)} autoComplete="country" className={`${FIELD} w-full border border-input`}>
            {WORLD_COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="pw-email">{t("email")}</Label>
        <Input id="pw-email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} className={FIELD} />
      </div>
      {mode !== "reset" && (
        <div className="space-y-1.5">
          <Label htmlFor="pw-password">{t("password")}</Label>
          <Input id="pw-password" type="password" autoComplete={mode === "signUp" ? "new-password" : "current-password"} required value={password} onChange={(e) => setPassword(e.target.value)} className={FIELD} />
          {mode === "signUp" && <p className="text-xs text-oboya-blue-dark/60">{t("hint", { min: PASSWORD_MIN_LENGTH })}</p>}
        </div>
      )}
      <Turnstile onToken={setToken} resetKey={captchaKey} />
      {error && <p role="alert" className="text-sm font-medium text-oboya-orange">{error}</p>}
      <Button type="submit" disabled={busy} className={BTN}>
        {mode === "signIn" ? (busy ? t("signingIn") : t("signIn")) : mode === "signUp" ? (busy ? t("signingUp") : t("signUp")) : busy ? t("sending") : t("sendReset")}
      </Button>
      <div className="flex flex-col items-start">
        {mode !== "signUp" && <button type="button" className={LINK} onClick={() => { setMode("signUp"); setError(null); }}>{t("toSignUp")}</button>}
        {mode !== "signIn" && <button type="button" className={LINK} onClick={() => { setMode("signIn"); setError(null); }}>{t("toSignIn")}</button>}
        {mode === "signIn" && <button type="button" className={LINK} onClick={() => { setMode("reset"); setError(null); }}>{t("forgot")}</button>}
        <Link href={{ pathname: "/account/login", query: { next } }} className={`${LINK} inline-flex items-center`}>{t("useCode")}</Link>
      </div>
    </form>
  );
}
