"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRouter } from "@/i18n/navigation";
import { getCountryRule } from "@/lib/account/countries";
import { accountRequest, CARD_CLASS, FIELD_CLASS, PRIMARY_BTN } from "./api";

/** Shown to a signed-in customer who has no company yet (e.g. skipped the light signup step). */
export function CompanyCreateForm({ countryCode, fullName, phone }: { countryCode: string; fullName: string; phone: string }) {
  const t = useTranslations("account.company");
  const router = useRouter();
  const rule = getCountryRule(countryCode);
  const [name, setName] = useState(fullName);
  const [type, setType] = useState<"company" | "individual">(rule.accountTypes[0] ?? "company");
  const [legal, setLegal] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    if (!name.trim() || (type === "company" && !legal.trim())) return setError(t("errors.validation"));
    setBusy(true);
    const res = await accountRequest("POST", "/api/account/company", { fullName: name, phone, accountType: type, legalName: legal });
    setBusy(false);
    if (res.ok || res.status === 409) return router.refresh();
    setError(t("errors.generic"));
  }

  return (
    <form className={`${CARD_CLASS} space-y-4`} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <h2 className="text-base font-semibold text-oboya-blue-dark">{t("create.title")}</h2>
      <p className="text-sm text-oboya-blue-dark/70">{t("create.lead")}</p>
      <div className="space-y-1.5">
        <Label htmlFor="acct-create-name">{t("create.fullName")}</Label>
        <Input id="acct-create-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={FIELD_CLASS} />
      </div>
      {rule.accountTypes.length > 1 && (
        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="mb-1 text-sm font-medium">{t("accountType")}</legend>
          {rule.accountTypes.map((v) => (
            <label key={v} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm ${type === v ? "border-oboya-blue bg-oboya-soft-white" : "border-input"}`}>
              <input type="radio" name="acct-create-type" checked={type === v} onChange={() => setType(v)} className="accent-[var(--oboya-blue)]" />
              {t(`types.${v}`)}
            </label>
          ))}
        </fieldset>
      )}
      {type === "company" && (
        <div className="space-y-1.5">
          <Label htmlFor="acct-create-legal">{t("legalName")}</Label>
          <Input id="acct-create-legal" autoComplete="organization" value={legal} onChange={(e) => setLegal(e.target.value)} className={FIELD_CLASS} />
        </div>
      )}
      {error && <p role="alert" className="text-sm font-medium text-oboya-orange">{error}</p>}
      <Button type="submit" disabled={busy} className={`${PRIMARY_BTN} w-full sm:w-auto`}>{busy ? t("saving") : t("create.submit")}</Button>
    </form>
  );
}
