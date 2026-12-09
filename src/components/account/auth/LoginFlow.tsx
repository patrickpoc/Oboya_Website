"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft } from "lucide-react";
import NextLink from "next/link";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BODY_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { createClient } from "@/lib/supabase/client";
import { isValidEmail } from "@/lib/security/email";
import { WORLD_COUNTRIES } from "@/lib/contact/world-countries";
import { getCountryRule } from "@/lib/account/countries/registry";
import { useShopOptional } from "@/contexts/ShopContext";
import { refreshAccountSummary } from "@/hooks/useAccountSummary";
import { isAllCountries } from "@/lib/shop/market";
import { OAuthButtons } from "./OAuthButtons";
import { Turnstile, TURNSTILE_SITE_KEY } from "./Turnstile";

type Step = "start" | "code" | "profile" | "staff";
const COOLDOWN = 30;
const FIELD = "h-11 rounded-lg bg-white px-3 text-base";
const BTN = "h-11 w-full rounded-full bg-oboya-blue text-white hover:bg-oboya-blue/90";
const DEFAULT_COUNTRY: Record<string, string> = { "pt-BR": "BR", "zh-CN": "CN", es: "ES", en: "US" };

const post = (url: string, body: unknown) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export type LoginFlags = { password: boolean; google: boolean; microsoft: boolean };

const INVITE_NEXT = /^\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?account\/invite\//;

export function LoginFlow({
  next, initialStaffError, flags, onDone, headingAs: H = "h1",
}: { next: string; initialStaffError: boolean; flags: LoginFlags; onDone?: () => void; headingAs?: "h1" | "h2" }) {
  const t = useTranslations("account");
  const locale = useLocale();
  const marketCountry = useShopOptional()?.countryCode;
  // Invitees join an existing company: the light step only collects name/phone.
  const isInvite = INVITE_NEXT.test(next);
  const [step, setStep] = useState<Step>(initialStaffError ? "staff" : "start");
  const [country, setCountry] = useState(() => {
    const m = marketCountry && !isAllCountries(marketCountry) ? marketCountry.toUpperCase() : "";
    return WORLD_COUNTRIES.some((c) => c.code === m) ? m : (DEFAULT_COUNTRY[locale] ?? "US");
  });
  const countries = useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try { names = new Intl.DisplayNames([locale], { type: "region" }); } catch { /* fallback to English names */ }
    return WORLD_COUNTRIES
      .map((c) => ({ code: c.code, name: names?.of(c.code) ?? c.name }))
      .sort((a, b) => a.name.localeCompare(b.name, locale));
  }, [locale]);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [accountType, setAccountType] = useState<"company" | "individual">("company");
  const [legalName, setLegalName] = useState("");
  const [phone, setPhone] = useState("");

  const rule = getCountryRule(country);
  const phoneExample = rule.dialCode ? `${rule.dialCode} ...` : "+1 555 0100";

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const finish = () => {
    if (!onDone) return window.location.assign(next);
    void refreshAccountSummary();
    onDone();
  };

  async function sendCode() {
    setError(null);
    setNotice(null);
    const addr = email.trim().toLowerCase();
    if (!country) return setError(t("login.errors.country"));
    if (!isValidEmail(addr)) return setError(t("login.errors.email"));
    if (TURNSTILE_SITE_KEY && !token) return setError(t("login.captchaRequired"));
    setBusy(true);
    try {
      const { error: err } = await createClient().auth.signInWithOtp({
        email: addr,
        options: { shouldCreateUser: true, ...(token ? { captchaToken: token } : {}) },
      });
      if (err) {
        setError(err.status === 429 ? t("login.errors.rateLimited") : t("login.errors.send"));
        return;
      }
      setEmail(addr);
      setStep("code");
      setCooldown(COOLDOWN);
    } catch {
      setError(t("login.errors.send"));
    } finally {
      setToken(null);
      setCaptchaKey((k) => k + 1);
      setBusy(false);
    }
  }

  async function verify() {
    setError(null);
    const digits = code.replace(/\D/g, "");
    if (digits.length !== 6) return setError(t("login.errors.code"));
    setBusy(true);
    try {
      const supabase = createClient();
      const { error: err } = await supabase.auth.verifyOtp({ email, token: digits, type: "email" });
      if (err) return setError(err.status === 429 ? t("login.errors.rateLimited") : t("login.errors.invalidCode"));
      const res = await post("/api/account/bootstrap", { country, locale });
      if (res.status === 409) {
        await supabase.auth.signOut();
        return setStep("staff");
      }
      if (!res.ok) return setError(t("login.errors.auth"));
      const data = (await res.json()) as { created?: boolean };
      if (data.created) setStep("profile");
      else finish();
    } catch {
      setError(t("login.errors.generic"));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (cooldown > 0 || busy) return;
    if (TURNSTILE_SITE_KEY && !token) return setError(t("login.captchaRequired"));
    await sendCode();
    setNotice(t("login.resent"));
  }

  async function saveProfile() {
    setError(null);
    if (!fullName.trim()) return setError(t("login.profile.errors.fullName"));
    if (!isInvite && accountType === "company" && !legalName.trim()) return setError(t("login.profile.errors.companyName"));
    setBusy(true);
    try {
      const res = isInvite
        ? await fetch("/api/account/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fullName, phone }) })
        : await post("/api/account/company", { fullName, accountType, legalName, phone });
      if (res.ok || res.status === 409) return finish();
      const body = (await res.json().catch(() => ({}))) as { field?: string; fields?: string[] };
      setError(body.field === "phone" || body.fields?.includes("phone") ? t("login.profile.errors.phone", { example: phoneExample }) : t("login.profile.errors.generic"));
    } catch {
      setError(t("login.profile.errors.generic"));
    } finally {
      setBusy(false);
    }
  }

  const card = "mx-auto w-full max-w-md rounded-2xl border border-border/60 bg-white p-5 shadow-[var(--shadow-card)] sm:p-8";
  const err = error && (
    <p role="alert" className="text-sm font-medium text-oboya-orange">{error}</p>
  );

  return (
    <div className={card}>
      <div aria-live="polite" className="sr-only">{notice}</div>

      {step === "staff" && (
        <div className="space-y-4">
          <H className={`${TITLE_CLASS} text-oboya-blue-dark`}>{t("staffAccount.title")}</H>
          <p className={`${BODY_CLASS} text-oboya-blue-dark/80`}>{t("staffAccount.body")}</p>
          <NextLink href="/admin/login" className="inline-flex h-11 w-full items-center justify-center rounded-full bg-oboya-blue px-4 text-sm font-medium text-white hover:bg-oboya-blue/90">
            {t("staffAccount.cta")}
          </NextLink>
        </div>
      )}

      {step === "start" && (
        <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); void sendCode(); }}>
          {!onDone && (
            <Link href="/shop" className="inline-flex min-h-11 items-center gap-1 text-sm text-oboya-blue-dark/70 hover:text-oboya-blue">
              <ArrowLeft className="size-4" aria-hidden /> {t("login.back")}
            </Link>
          )}
          <H className={`${TITLE_CLASS} text-oboya-blue-dark`}>{t("login.title")}</H>
          <p className={`${BODY_CLASS} text-oboya-blue-dark/80`}>{t("login.lead")}</p>
          <div className="space-y-1.5">
            <Label htmlFor="acc-country">{t("login.country")}</Label>
            <select
              id="acc-country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              autoComplete="country"
              className={`${FIELD} w-full border border-input`}
            >
              {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
            <p className="text-xs text-oboya-blue-dark/60">{t("login.countryHint")}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="acc-email">{t("login.email")}</Label>
            <Input
              id="acc-email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
              required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("login.emailPlaceholder")} className={FIELD}
            />
          </div>
          <Turnstile onToken={setToken} resetKey={captchaKey} />
          {err}
          <Button type="submit" disabled={busy} className={BTN}>{busy ? t("login.sending") : t("login.sendCode")}</Button>
          {(flags.google || flags.microsoft) && (
            <>
              <p className="text-center text-xs text-oboya-blue-dark/60">{t("login.or")}</p>
              <OAuthButtons flags={flags} next={next} />
            </>
          )}
          {flags.password && (
            <Link href={{ pathname: "/account/login/password", query: { next } }} className="inline-flex min-h-11 items-center text-sm text-oboya-blue underline">
              {t("login.usePassword")}
            </Link>
          )}
          <p className="text-xs text-oboya-blue-dark/60">
            {t("login.privacy")}{" "}
            <Link href="/privacy" className="underline">{t("login.privacyLink")}</Link>
          </p>
        </form>
      )}

      {step === "code" && (
        <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); void verify(); }}>
          <H className={`${TITLE_CLASS} text-oboya-blue-dark`}>{t("login.codeTitle")}</H>
          <p className={`${BODY_CLASS} text-oboya-blue-dark/80`}>{t("login.codeLead", { email })}</p>
          <div className="space-y-1.5">
            <Label htmlFor="acc-code">{t("login.codeLabel")}</Label>
            <Input
              id="acc-code" inputMode="numeric" pattern="[0-9]*" autoComplete="one-time-code" maxLength={12}
              autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d\s-]/g, ""))}
              className={`${FIELD} text-center font-mono text-2xl tracking-[0.4em]`}
            />
          </div>
          {err}
          <Button type="submit" disabled={busy} className={BTN}>{busy ? t("login.verifying") : t("login.verify")}</Button>
          <Turnstile onToken={setToken} resetKey={captchaKey} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" onClick={() => { setStep("start"); setCode(""); setError(null); }} className="min-h-11 text-sm text-oboya-blue underline">
              {t("login.edit")}
            </button>
            <button type="button" onClick={() => void resend()} disabled={cooldown > 0 || busy} className="min-h-11 text-sm text-oboya-blue underline disabled:text-oboya-blue-dark/50 disabled:no-underline">
              {cooldown > 0 ? t("login.resendIn", { seconds: cooldown }) : t("login.resend")}
            </button>
          </div>
        </form>
      )}

      {step === "profile" && (
        <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); void saveProfile(); }}>
          <H className={`${TITLE_CLASS} text-oboya-blue-dark`}>{t("login.profile.title")}</H>
          <p className={`${BODY_CLASS} text-oboya-blue-dark/80`}>{t("login.profile.lead")}</p>
          <div className="space-y-1.5">
            <Label htmlFor="acc-name">{t("login.profile.fullName")}</Label>
            <Input id="acc-name" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} className={FIELD} />
          </div>
          {!isInvite && rule.accountTypes.length > 1 && (
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium">{t("login.profile.buyingAs")}</legend>
              <div className="grid grid-cols-2 gap-2">
                {(["company", "individual"] as const).map((v) => (
                  <label key={v} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm ${accountType === v ? "border-oboya-blue bg-oboya-soft-white" : "border-input"}`}>
                    <input type="radio" name="acc-type" checked={accountType === v} onChange={() => setAccountType(v)} className="accent-[var(--oboya-blue)]" />
                    {t(`login.profile.${v}`)}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {!isInvite && accountType === "company" && (
            <div className="space-y-1.5">
              <Label htmlFor="acc-company">{t("login.profile.companyName")}</Label>
              <Input id="acc-company" autoComplete="organization" value={legalName} onChange={(e) => setLegalName(e.target.value)} className={FIELD} />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="acc-phone">{t("login.profile.phone")}</Label>
            <Input id="acc-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={phoneExample} className={FIELD} />
            <p className="text-xs text-oboya-blue-dark/60">{t("login.profile.phoneHint", { example: phoneExample })}</p>
          </div>
          {err}
          <Button type="submit" disabled={busy} className={BTN}>{busy ? t("login.profile.saving") : t("login.profile.continue")}</Button>
          <button type="button" onClick={finish} className="min-h-11 w-full text-sm text-oboya-blue underline">{t("login.profile.skip")}</button>
        </form>
      )}
    </div>
  );
}
