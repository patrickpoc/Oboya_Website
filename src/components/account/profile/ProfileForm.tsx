"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { accountRequest, CARD_CLASS, FIELD_CLASS, focusField, PRIMARY_BTN, SECONDARY_BTN, SELECT_CLASS } from "@/components/account/company/api";
import { useAccountFormat } from "@/components/account/use-account-format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRouter } from "@/i18n/navigation";
import { useAccountSummary } from "@/hooks/useAccountSummary";
import { getCountryRule, normalizePhone, validatePhone } from "@/lib/account/countries";
import { PROFILE_LOCALES } from "@/lib/account/profile.shared";
import { WORLD_COUNTRIES } from "@/lib/contact/world-countries";

type Msg = { kind: "ok" | "error"; text: string } | null;
const LOCALE_NAMES: Record<string, string> = { en: "English", "pt-BR": "Português (Brasil)", es: "Español", "zh-CN": "简体中文" };

function Status({ msg }: { msg: Msg }) {
  return (
    <div aria-live="polite" role="status" className="min-h-5 text-sm">
      {msg && <p className={msg.kind === "ok" ? "font-medium text-oboya-green" : "font-medium text-oboya-orange"}>{msg.text}</p>}
    </div>
  );
}

/** Personal data (name, phone, e-mail language) and country change. `focus` comes from the completeness CTA. */
export function ProfileForm({
  fullName: initialName, phone: initialPhone, locale: initialLocale, countryCode, focus,
}: { fullName: string; phone: string; locale: string; countryCode: string; focus?: string }) {
  const t = useTranslations("account.profile");
  const router = useRouter();
  const { refresh } = useAccountSummary();
  const { country } = useAccountFormat();
  const [fullName, setFullName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [locale, setLocale] = useState(initialLocale);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const [fields, setFields] = useState<string[]>([]);
  const [newCountry, setNewCountry] = useState(countryCode);
  const [confirmCountry, setConfirmCountry] = useState(false);
  const [countryMsg, setCountryMsg] = useState<Msg>(null);

  const rule = getCountryRule(countryCode);
  const example = rule.dialCode ? `${rule.dialCode} ...` : "+1 555 0100";
  const phoneBad = !!phone.trim() && !validatePhone(rule, normalizePhone(phone));

  useEffect(() => {
    if (!focus) return;
    const id = { fullName: "profile-fullName", phone: "profile-phone", country: "profile-country" }[focus];
    if (id) setTimeout(() => focusField(id), 50);
  }, [focus]);

  async function save() {
    setMsg(null);
    setFields([]);
    if (phoneBad) return setMsg({ kind: "error", text: t("errors.validation") });
    setBusy(true);
    const res = await accountRequest("PATCH", "/api/account/profile", { fullName, phone, locale });
    setBusy(false);
    if (!res.ok) {
      setFields(res.data.fields ?? []);
      return setMsg({ kind: "error", text: res.status === 429 ? t("errors.rateLimited") : res.status === 400 ? t("errors.validation") : t("errors.generic") });
    }
    setMsg({ kind: "ok", text: t("personal.saved") });
    void refresh();
    router.refresh();
  }

  async function changeCountry() {
    setBusy(true);
    const res = await accountRequest("POST", "/api/account/profile/country", { country: newCountry });
    setBusy(false);
    setConfirmCountry(false);
    if (!res.ok) return setCountryMsg({ kind: "error", text: res.status === 429 ? t("errors.rateLimited") : t("errors.generic") });
    setCountryMsg({ kind: "ok", text: t("personal.countrySaved") });
    void refresh();
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <form className={`${CARD_CLASS} space-y-4`} noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <h2 className="text-base font-semibold text-oboya-blue-dark">{t("personal.title")}</h2>
        <div className="space-y-1.5">
          <Label htmlFor="profile-fullName">{t("personal.fullName")}</Label>
          <Input id="profile-fullName" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={200} autoComplete="name" aria-invalid={fields.includes("fullName") || undefined} className={FIELD_CLASS} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="profile-phone">{t("personal.phone")}</Label>
          <Input id="profile-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={example}
            aria-invalid={phoneBad || fields.includes("phone") || undefined} aria-describedby="profile-phone-hint" className={FIELD_CLASS} />
          <p id="profile-phone-hint" className={`text-xs ${phoneBad ? "font-medium text-oboya-orange" : "text-oboya-blue-dark/60"}`}>
            {phoneBad ? t("personal.phoneBad", { dial: rule.dialCode || "+" }) : t("personal.phoneHint", { example })}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="profile-locale">{t("language.label")}</Label>
          <select id="profile-locale" value={locale} onChange={(e) => setLocale(e.target.value)} className={SELECT_CLASS}>
            {PROFILE_LOCALES.map((l) => <option key={l} value={l}>{LOCALE_NAMES[l]}</option>)}
          </select>
          <p className="text-xs text-oboya-blue-dark/60">{t("language.lead")}</p>
        </div>
        <Status msg={msg} />
        <Button type="submit" disabled={busy} className={`${PRIMARY_BTN} w-full sm:w-auto`}>{busy ? t("personal.saving") : t("personal.save")}</Button>
      </form>

      <section className={`${CARD_CLASS} space-y-3`}>
        <div className="space-y-1.5">
          <Label htmlFor="profile-country">{t("personal.country")}</Label>
          <select id="profile-country" value={newCountry} onChange={(e) => { setNewCountry(e.target.value); setConfirmCountry(false); setCountryMsg(null); }} className={SELECT_CLASS}>
            {WORLD_COUNTRIES.map((c) => <option key={c.code} value={c.code}>{country(c.code) || c.name}</option>)}
          </select>
          <p className="text-xs text-oboya-blue-dark/60">{t("personal.countryHint")}</p>
        </div>
        {newCountry !== countryCode && !confirmCountry && (
          <Button type="button" variant="outline" className={SECONDARY_BTN} onClick={() => setConfirmCountry(true)}>{t("personal.countryChange")}</Button>
        )}
        {confirmCountry && (
          <div className="space-y-3 rounded-xl bg-oboya-soft-white p-3 text-sm text-oboya-blue-dark/80">
            <p role="alert">{t("personal.countryWarn")}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={busy} className={PRIMARY_BTN} onClick={() => void changeCountry()}>{t("personal.countryConfirm")}</Button>
              <Button type="button" variant="outline" className={SECONDARY_BTN} onClick={() => { setConfirmCountry(false); setNewCountry(countryCode); }}>{t("personal.cancel")}</Button>
            </div>
          </div>
        )}
        <Status msg={countryMsg} />
      </section>
    </div>
  );
}
