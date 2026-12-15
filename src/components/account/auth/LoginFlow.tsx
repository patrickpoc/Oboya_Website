"use client";

import { CountryCombobox } from "@/components/ui/country-combobox";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft } from "lucide-react";
import NextLink from "next/link";
import { Link, useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LEAD_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { createClient } from "@/lib/supabase/client";
import { isValidEmail } from "@/lib/security/email";
import { WORLD_COUNTRIES } from "@/lib/contact/world-countries";
import { useShopOptional } from "@/contexts/ShopContext";
import { refreshAccountSummary } from "@/hooks/useAccountSummary";
import { isAllCountries } from "@/lib/shop/market";
import { PASSWORD_MIN_LENGTH, passwordStrength } from "@/lib/account/password-rules";
import { OAuthButtons } from "./OAuthButtons";
import { PasswordField } from "./PasswordField";
import { AuthTransitionOverlay, hideAuthOverlay, showAuthOverlay } from "./AuthTransitionOverlay";
import { Turnstile, TURNSTILE_SITE_KEY } from "./Turnstile";

type Step = "signin" | "start" | "code" | "password" | "staff";
/** create = new account, code = sign in with an e-mail code, reset = forgot password (code, then a new password). */
type Mode = "create" | "code" | "reset";
const COOLDOWN = 30;
const FIELD = "h-11 rounded-lg bg-white px-3 text-base";
const BTN2 = "h-11 w-full rounded-full border border-input bg-white text-oboya-blue-dark hover:bg-oboya-soft-white";
const LINK = "inline-flex min-h-11 items-center text-sm text-oboya-blue underline";
const BTN = "h-11 w-full rounded-full bg-oboya-blue text-white hover:bg-oboya-blue/90";
const DEFAULT_COUNTRY: Record<string, string> = { "pt-BR": "BR", "zh-CN": "CN", es: "ES", en: "US" };

const post = (url: string, body: unknown) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export type LoginFlags = { password: boolean; google: boolean; microsoft: boolean };

const CHECKOUT_NEXT = /^\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?checkout(?:[/?#]|$)/;

export function LoginFlow({
  next, initialStaffError, flags, onDone, headingAs: H = "h1", bare = false,
}: { next: string; initialStaffError: boolean; flags: LoginFlags; onDone?: () => void; headingAs?: "h1" | "h2"; /** No card chrome (inside a dialog). */ bare?: boolean }) {
  const t = useTranslations("account");
  const locale = useLocale();
  const router = useRouter();
  const marketCountry = useShopOptional()?.countryCode;
  // Inside checkout the buyer stays put: CompletenessCard collects whatever is missing.
  const inCheckout = CHECKOUT_NEXT.test(next);
  const [step, setStep] = useState<Step>(initialStaffError ? "staff" : flags.password ? "signin" : "start");
  const [mode, setMode] = useState<Mode>(flags.password ? "create" : "code");
  const [password, setPassword] = useState("");
  const [created, setCreated] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  // false during SSR and hydration, true after: keeps the first client render identical to the server's.
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const market = mounted && marketCountry && !isAllCountries(marketCountry) ? marketCountry.toUpperCase() : "";
  const country = picked ?? (WORLD_COUNTRIES.some((c) => c.code === market) ? market : (DEFAULT_COUNTRY[locale] ?? "US"));
  const setCountry = setPicked;
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const finish = () => {
    if (!onDone) return window.location.assign(next);
    // Stays on the page (dialog/checkout): keep the veil only while the account state refreshes.
    void refreshAccountSummary().finally(() => setTimeout(hideAuthOverlay, 250));
    onDone();
  };

  const goto = (s: Step, m?: Mode) => {
    setError(null);
    setNotice(null);
    setToken(null);
    setCaptchaKey((k) => k + 1);
    if (m) setMode(m);
    setStep(s);
  };
  /** Registration is finished on the profile page (password, name, phone, company), not inside the login flow. */
  const setup = () => {
    onDone?.();
    router.push(`/account/profile?setup=1&next=${encodeURIComponent(next)}` as "/account/profile");
  };
  async function afterAuth(isNew: boolean, hasPassword: boolean) {
    showAuthOverlay();
    if (inCheckout) return finish();
    if (isNew || (flags.password && !hasPassword)) return setup();
    // Returning customer: only send to setup while the registration is still incomplete.
    const me = await fetch("/api/account/me", { cache: "no-store", credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    return me?.signedIn !== false && me?.completeness?.complete === false ? setup() : finish();
  }

  async function signIn() {
    setError(null);
    const addr = email.trim().toLowerCase();
    if (!isValidEmail(addr)) return setError(t("login.errors.email"));
    if (!password) return setError(t("login.errors.passwordRequired"));
    if (TURNSTILE_SITE_KEY && !token) return setError(t("login.captchaRequired"));
    setBusy(true);
    let rearm = true;
    try {
      // Server route: forwards the (invisible) Turnstile token to Supabase Auth CAPTCHA with the password grant.
      const res = await post("/api/account/auth/password/sign-in", { email: addr, password, locale, ...(token ? { captchaToken: token } : {}) });
      if (res.status === 409) return setStep("staff");
      if (res.status === 429) return setError(t("login.errors.rateLimited"));
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        return setError(res.status === 401 ? t("login.errors.invalidCredentials") : body.error === "captcha" ? t("login.captchaFailed") : t("login.errors.generic"));
      }
      rearm = false;
      const data = (await res.json().catch(() => ({}))) as { created?: boolean };
      setPassword("");
      await afterAuth(!!data.created, true);
    } catch {
      hideAuthOverlay();
      setError(t("login.errors.generic"));
    } finally {
      // Tokens are single-use: re-arm the widget after any failed attempt.
      if (rearm) {
        setToken(null);
        setCaptchaKey((k) => k + 1);
      }
      setBusy(false);
    }
  }

  async function savePassword() {
    setError(null);
    if ([...password].length < PASSWORD_MIN_LENGTH) return setError(t("password.errors.tooShort", { min: PASSWORD_MIN_LENGTH }));
    setBusy(true);
    try {
      const res = await post("/api/account/auth/password/change", { password });
      const body = (await res.json().catch(() => ({}))) as { error?: string; reason?: string };
      if (res.ok) {
        setPassword("");
        return afterAuth(created, true);
      }
      if (res.status === 429) return setError(t("password.errors.rateLimited"));
      if (body.error === "reauth_required") return setError(t("login.errors.reauth"));
      if (body.error === "weakPassword") {
        return setError(body.reason === "breached" ? t("password.errors.breached") : body.reason === "tooLong" ? t("password.errors.tooLong") : t("password.errors.tooShort", { min: PASSWORD_MIN_LENGTH }));
      }
      setError(t("password.errors.generic"));
    } catch {
      hideAuthOverlay();
      setError(t("password.errors.generic"));
    } finally {
      setBusy(false);
    }
  }

  async function sendCode() {
    setError(null);
    setNotice(null);
    const addr = email.trim().toLowerCase();
    if (!country) return setError(t("login.errors.country"));
    if (!isValidEmail(addr)) return setError(t("login.errors.email"));
    if (TURNSTILE_SITE_KEY && !token) return setError(t("login.captchaRequired"));
    setBusy(true);
    try {
      // Server route: rate limits, then asks Supabase to send the code with the Turnstile token (Supabase CAPTCHA).
      const res = await post("/api/account/auth/send-code", { email: addr, locale, ...(token ? { captchaToken: token } : {}) });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(res.status === 429 ? t("login.errors.rateLimited") : body.error === "captcha" ? t("login.captchaFailed") : t("login.errors.send"));
        return false;
      }
      setEmail(addr);
      setStep("code");
      setCooldown(COOLDOWN);
      return true;
    } catch {
      setError(t("login.errors.send"));
      return false;
    } finally {
      setToken(null);
      setCaptchaKey((k) => k + 1);
      setBusy(false);
    }
  }

  async function verify() {
    setError(null);
    const digits = code.replace(/\D/g, "");
    if (digits.length < 6 || digits.length > 8) return setError(t("login.errors.code"));
    setBusy(true);
    try {
      const supabase = createClient();
      const { data: verified, error: err } = await supabase.auth.verifyOtp({ email, token: digits, type: "email" });
      if (err) return setError(err.status === 429 ? t("login.errors.rateLimited") : t("login.errors.invalidCode"));
      // Keep the OTP email language in sync with the site language for the next code.
      if (verified.user?.user_metadata?.locale !== locale) await supabase.auth.updateUser({ data: { locale } }).catch(() => {});
      const res = await post("/api/account/bootstrap", { country, locale });
      if (res.status === 409) {
        await supabase.auth.signOut();
        return setStep("staff");
      }
      if (!res.ok) return setError(t("login.errors.auth"));
      const data = (await res.json()) as { created?: boolean; hasPassword?: boolean };
      setCreated(!!data.created);
      setCode("");
      // Only the forgot-password flow asks for a new password here; new accounts set theirs on the profile page.
      if (flags.password && mode === "reset") setStep("password");
      else await afterAuth(!!data.created, !!data.hasPassword);
    } catch {
      hideAuthOverlay();
      setError(t("login.errors.generic"));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (cooldown > 0 || busy) return;
    if (TURNSTILE_SITE_KEY && !token) return setError(t("login.captchaRequired"));
    if (await sendCode()) setNotice(t("login.resent"));
  }

  const card = bare
    ? "w-full"
    : "mx-auto w-full max-w-md rounded-2xl border border-border/60 bg-white p-5 shadow-[var(--shadow-card)] sm:p-8";
  const err = error && (
    <p role="alert" className="text-sm font-medium text-oboya-orange">{error}</p>
  );

  const strength = passwordStrength(password);
  const back = !onDone && (
    <Link href="/shop" className="inline-flex min-h-11 items-center gap-1 text-sm text-oboya-blue-dark/70 hover:text-oboya-blue">
      <ArrowLeft className="size-4" aria-hidden /> {t("login.back")}
    </Link>
  );
  const emailField = (
    <div className="space-y-1.5">
      <Label htmlFor="acc-email">{t("login.email")}</Label>
      <Input
        id="acc-email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
        required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("login.emailPlaceholder")} className={FIELD}
      />
    </div>
  );
  const privacy = (
    <p className="text-xs text-oboya-blue-dark/75">
      {t("login.privacy")}{" "}
      <Link href="/privacy" className="underline">{t("login.privacyLink")}</Link>
    </p>
  );

  return (
    <div className={card}>
      {!onDone && <AuthTransitionOverlay />}
      <div aria-live="polite" className="sr-only">{notice}</div>

      {step === "staff" && (
        <div className="space-y-4">
          <H className={`${TITLE_CLASS} text-center text-oboya-blue-dark`}>{t("staffAccount.title")}</H>
          <p className={`${LEAD_CLASS} text-center text-oboya-blue-dark/80`}>{t("staffAccount.body")}</p>
          <NextLink href="/admin/login" className="inline-flex h-11 w-full items-center justify-center rounded-full bg-oboya-blue px-4 text-sm font-medium text-white hover:bg-oboya-blue/90">
            {t("staffAccount.cta")}
          </NextLink>
        </div>
      )}

      {step === "signin" && (
        <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); void signIn(); }}>
          {back}
          <H className={`${TITLE_CLASS} text-center text-oboya-blue-dark`}>{t("login.signInTitle")}</H>
          <p className={`${LEAD_CLASS} text-center text-oboya-blue-dark/80`}>{t("login.signInLead")}</p>
          {emailField}
          <PasswordField id="acc-password" label={t("login.password")} value={password} onChange={setPassword} autoComplete="current-password" />
          <button type="button" className={LINK} onClick={() => goto("start", "reset")}>{t("login.forgot")}</button>
          <Turnstile action="account-signin" onToken={setToken} resetKey={captchaKey} errorText={t("login.captchaFailed")} />
          {err}
          <Button type="submit" disabled={busy} className={BTN}>{busy ? t("login.signingIn") : t("login.signIn")}</Button>
          <Button type="button" variant="outline" className={BTN2} onClick={() => goto("start", "create")}>{t("login.createAccount")}</Button>
          {(flags.google || flags.microsoft) && (
            <>
              <p className="text-center text-xs text-oboya-blue-dark/75">{t("login.or")}</p>
              <OAuthButtons flags={flags} next={next} />
            </>
          )}
          <button type="button" className={LINK} onClick={() => goto("start", "code")}>{t("login.useCode")}</button>
          {privacy}
        </form>
      )}

      {step === "start" && (
        <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); void sendCode(); }}>
          {flags.password ? (
            <button type="button" className={`${LINK} gap-1 text-oboya-blue-dark/70`} onClick={() => goto("signin")}>
              <ArrowLeft className="size-4" aria-hidden /> {t("login.backToSignIn")}
            </button>
          ) : back}
          <H className={`${TITLE_CLASS} text-center text-oboya-blue-dark`}>{t(flags.password ? `login.start.${mode}.title` : "login.title")}</H>
          <p className={`${LEAD_CLASS} text-center text-oboya-blue-dark/80`}>{t(flags.password ? `login.start.${mode}.lead` : "login.lead")}</p>
          {(mode === "create" || !flags.password) && (
            <div className="space-y-1.5">
              <Label htmlFor="acc-country">{t("login.country")}</Label>
              <CountryCombobox id="acc-country" value={country} onChange={setCountry} label={t("login.country")} />
              <p className="text-xs text-oboya-blue-dark/75">{t("login.countryHint")}</p>
            </div>
          )}
          {emailField}
          <Turnstile action="send-code" onToken={setToken} resetKey={captchaKey} errorText={t("login.captchaFailed")} />
          {err}
          <Button type="submit" disabled={busy} className={BTN}>{busy ? t("login.sending") : t("login.sendCode")}</Button>
          {!flags.password && (flags.google || flags.microsoft) && (
            <>
              <p className="text-center text-xs text-oboya-blue-dark/75">{t("login.or")}</p>
              <OAuthButtons flags={flags} next={next} />
            </>
          )}
          {privacy}
        </form>
      )}

      {step === "code" && (
        <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); void verify(); }}>
          <H className={`${TITLE_CLASS} text-center text-oboya-blue-dark`}>{t("login.codeTitle")}</H>
          <p className={`${LEAD_CLASS} text-center text-oboya-blue-dark/80`}>{t("login.codeLead", { email })}</p>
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
          {/* Verifying needs no captcha; the (invisible) widget only arms the resend once the cooldown is over. */}
          {cooldown === 0 && <Turnstile action="send-code" onToken={setToken} resetKey={captchaKey} errorText={t("login.captchaFailed")} />}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" onClick={() => { goto("start"); setCode(""); }} className="min-h-11 text-sm text-oboya-blue underline">
              {t("login.edit")}
            </button>
            <button type="button" onClick={() => void resend()} disabled={cooldown > 0 || busy} className="min-h-11 text-sm text-oboya-blue underline disabled:text-oboya-blue-dark/75 disabled:no-underline">
              {cooldown > 0 ? t("login.resendIn", { seconds: cooldown }) : t("login.resend")}
            </button>
          </div>
        </form>
      )}

      {step === "password" && (
        <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); void savePassword(); }}>
          <H className={`${TITLE_CLASS} text-center text-oboya-blue-dark`}>{t("login.newPassword.resetTitle")}</H>
          <p className={`${LEAD_CLASS} text-center text-oboya-blue-dark/80`}>{t("login.newPassword.lead")}</p>
          <PasswordField id="acc-new-password" label={t("login.password")} value={password} onChange={setPassword} autoComplete="new-password" autoFocus>
            <p className="text-xs text-oboya-blue-dark/75">{t("password.hint", { min: PASSWORD_MIN_LENGTH })}</p>
            {password && (
              <p role="status" className={`text-xs font-medium ${strength === "short" ? "text-oboya-orange" : "text-oboya-blue"}`}>
                {t(`login.newPassword.strength.${strength}`, { min: PASSWORD_MIN_LENGTH })}
              </p>
            )}
          </PasswordField>
          {err}
          <Button type="submit" disabled={busy} className={BTN}>{busy ? t("login.newPassword.saving") : t("login.newPassword.save")}</Button>
        </form>
      )}
    </div>
  );
}
