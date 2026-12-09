"use client";

import { PhoneInput } from "@/components/ui/phone-input";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link } from "@/i18n/navigation";
import { completenessFocus } from "@/lib/account/countries/completeness";
import { getCountryRule } from "@/lib/account/countries/registry";
import type { FieldRef } from "@/lib/account/types";
import { buildSaveRequest, LIGHT_FIELDS } from "./completeness-save";

const FIELD = "h-11 rounded-lg bg-white px-3 text-base";

/**
 * Blocking card: the light fields are saved inline; documents/address go to the company page (cart is kept).
 * `embedded` drops the card chrome (used inside the checkout dialog).
 */
export function CompletenessCard({
  missing,
  countryCode,
  hasCompany,
  onSaved,
  embedded = false,
}: {
  missing: FieldRef[];
  countryCode: string;
  hasCompany: boolean;
  onSaved: () => void;
  embedded?: boolean;
}) {
  const t = useTranslations("checkout");
  const rule = getCountryRule(countryCode);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [accountType, setAccountType] = useState<"company" | "individual">(rule.accountTypes[0] ?? "company");
  const [legalName, setLegalName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsLight = missing.some((m) => LIGHT_FIELDS.includes(m));
  const rest = missing.filter((m) => !LIGHT_FIELDS.includes(m));
  const askName = !hasCompany || missing.includes("fullName");
  const askPhone = !hasCompany || missing.includes("phone");
  const phoneExample = rule.dialCode ? `${rule.dialCode} ...` : "+1 555 0100";

  // Prefill what the profile already has so the customer only types what is really missing.
  useEffect(() => {
    if (!needsLight) return;
    let live = true;
    fetch("/api/account/me", { cache: "no-store", credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((d: { profile?: { fullName?: string | null; phoneE164?: string | null } } | null) => {
        if (!live || !d?.profile) return;
        setFullName((v) => v || d.profile?.fullName || "");
        setPhone((v) => v || d.profile?.phoneE164 || "");
      })
      .catch(() => undefined);
    return () => { live = false; };
  }, [needsLight]);

  async function save() {
    setError(null);
    const req = buildSaveRequest({ hasCompany, missing, fullName, phone, accountType, legalName });
    if (!req.ok) return setError(req.error === "phone" ? t("complete.errors.phone", { example: phoneExample }) : t(`complete.errors.${req.error}`));
    setBusy(true);
    try {
      const res = await fetch(req.url, {
        method: req.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req.body),
      });
      if (res.ok || res.status === 409) return onSaved();
      const body = (await res.json().catch(() => ({}))) as { field?: string; fields?: string[] };
      setError(body.field === "phone" || body.fields?.includes("phone") ? t("complete.errors.phone", { example: phoneExample }) : t("complete.errors.generic"));
    } catch {
      setError(t("complete.errors.generic"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className={embedded ? undefined : "mt-4 rounded-2xl border border-oboya-orange/40 bg-white p-4 shadow-[var(--shadow-card)] sm:p-5"}
      aria-labelledby="checkout-complete-title"
    >
      <h2 id="checkout-complete-title" className="font-semibold text-oboya-blue-dark">{t("complete.title")}</h2>
      <p className="mt-1 text-sm text-oboya-blue-dark/70">{t("complete.lead")}</p>
      <ul className="mt-3 list-disc pl-5 text-sm text-oboya-blue-dark/80">
        {missing.map((m) => (
          <li key={m}>{m.startsWith("document:") ? t("complete.fields.document") : t(`complete.fields.${m}`)}</li>
        ))}
      </ul>
      {needsLight && (
        <form className="mt-4 space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
          {askName && (
            <div className="space-y-1.5">
              <Label htmlFor="co-name">{t("complete.fullName")}</Label>
              <Input id="co-name" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} className={FIELD} />
            </div>
          )}
          {!hasCompany && rule.accountTypes.length > 1 && (
            <fieldset className="grid grid-cols-2 gap-2">
              <legend className="mb-1 text-sm font-medium">{t("complete.buyingAs")}</legend>
              {(["company", "individual"] as const).map((v) => (
                <label key={v} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm ${accountType === v ? "border-oboya-blue bg-oboya-soft-white" : "border-input"}`}>
                  <input type="radio" name="co-type" checked={accountType === v} onChange={() => setAccountType(v)} className="accent-[var(--oboya-blue)]" />
                  {t(`complete.${v}`)}
                </label>
              ))}
            </fieldset>
          )}
          {!hasCompany && accountType === "company" && (
            <div className="space-y-1.5">
              <Label htmlFor="co-company">{t("complete.legalName")}</Label>
              <Input id="co-company" autoComplete="organization" value={legalName} onChange={(e) => setLegalName(e.target.value)} className={FIELD} />
            </div>
          )}
          {askPhone && (
          <div className="space-y-1.5">
            <Label htmlFor="co-phone">{t("complete.phone")}</Label>
            <PhoneInput id="co-phone" value={phone} onChange={setPhone} defaultCountry={countryCode} />
          </div>
          )}
          {error && <p role="alert" className="text-sm font-medium text-oboya-orange">{error}</p>}
          <Button type="submit" disabled={busy} className="h-11 w-full rounded-full bg-oboya-blue text-white hover:bg-oboya-blue/90">
            {busy ? t("complete.saving") : t("complete.save")}
          </Button>
        </form>
      )}
      {rest.length > 0 && (
        <Link href={{ pathname: "/account/company", query: { focus: completenessFocus(rest), next: "/checkout" } }} className="mt-4 inline-flex min-h-11 items-center text-sm text-oboya-blue underline">
          {t("complete.goToCompany")}
        </Link>
      )}
      {needsLight && rest.length > 0 && <p className="mt-1 text-xs text-oboya-blue-dark/60">{t("complete.afterSave")}</p>}
    </section>
  );
}
