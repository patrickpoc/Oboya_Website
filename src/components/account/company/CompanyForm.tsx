"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAccountFormat } from "@/components/account/use-account-format";
import { useRouter } from "@/i18n/navigation";
import { useAccountSummary } from "@/hooks/useAccountSummary";
import { focusTarget } from "@/lib/account/company.shared";
import { documentsFor, getCountryRule, validateDocument, validatePhone } from "@/lib/account/countries";
import { normalizePhone } from "@/lib/account/countries/validators";
import type { AccountType, Completeness, CustomerCompany } from "@/lib/account/types";
import { BackToCheckout } from "./BackToCheckout";
import { accountRequest, CARD_CLASS, FIELD_CLASS, focusField, PRIMARY_BTN } from "./api";

const PROGRESSIVE = new Set(["cnpj", "cpf"]);

/** Company/individual data and country-driven tax documents. Read-only unless the caller is owner/admin. */
export function CompanyForm({ company, canEdit, focus, backTo }: { company: CustomerCompany; canEdit: boolean; focus?: string; backTo?: string }) {
  const t = useTranslations("account.company");
  const td = useTranslations("account.documents");
  const tf = useTranslations("account.completeness.fields");
  const { country } = useAccountFormat();
  const router = useRouter();
  const { refresh } = useAccountSummary();
  const uid = useId();
  const rule = getCountryRule(company.countryCode);

  const [accountType, setAccountType] = useState<AccountType>(company.accountType);
  const [legalName, setLegalName] = useState(company.legalName);
  const [tradeName, setTradeName] = useState(company.tradeName ?? "");
  const [website, setWebsite] = useState(company.website ?? "");
  const [phone, setPhone] = useState(company.phoneE164 ?? "");
  const [taxIdLabel, setTaxIdLabel] = useState(company.taxIdLabel ?? "");
  const [docs, setDocs] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const d of rule.documents) {
      const v = d.storage === "tax_id" ? (company.taxIdType === d.taxIdType ? company.taxId : null) : company.registration?.[d.id];
      if (v) out[d.id] = d.mask(v);
    }
    return out;
  });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [serverFields, setServerFields] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const docRules = useMemo(() => documentsFor(rule, accountType), [rule, accountType]);
  const target = focusTarget(focus, docRules.map((d) => d.id));
  useEffect(() => {
    if (target) setTimeout(() => focusField(target), 50);
  }, [target]);

  const docState = (id: string) => {
    const v = docs[id]?.trim();
    if (!v) return "empty" as const;
    return validateDocument(rule, accountType, id, v).ok ? ("valid" as const) : ("invalid" as const);
  };
  const phoneBad = !!phone.trim() && !validatePhone(rule, normalizePhone(phone));
  const individual = accountType === "individual";
  const example = rule.dialCode ? `${rule.dialCode} ...` : "+1 555 0100";

  async function save() {
    setMessage(null);
    setServerFields([]);
    if (!legalName.trim() || phoneBad || docRules.some((d) => docState(d.id) === "invalid")) {
      setTouched({ all: true });
      return setMessage({ kind: "error", text: t("errors.validation") });
    }
    setBusy(true);
    const res = await accountRequest<{ completeness?: Completeness }>("PATCH", `/api/account/company/${company.id}`, {
      accountType, legalName, tradeName, website, phone, taxIdLabel, documents: docs,
    });
    setBusy(false);
    if (!res.ok) {
      setServerFields(res.data.fields ?? []);
      const key = res.data.error && res.data.error in (t.raw("errors") as object) ? res.data.error : "generic";
      return setMessage({ kind: "error", text: t(`errors.${key}` as "errors.generic") });
    }
    const missing = res.data.completeness?.missing ?? [];
    const labels = Array.from(new Set(missing.map((m) => (m.startsWith("document:") ? tf("document") : tf(m as "country")))));
    setMessage({
      kind: "ok",
      text: !res.data.completeness || res.data.completeness.complete ? t("savedComplete") : t("stillMissing", { fields: labels.join(", ") }),
    });
    void refresh();
    router.refresh();
  }

  const label = (id: string, text: string, opt?: boolean) => (
    <Label htmlFor={id} className="flex flex-wrap items-baseline gap-x-2">
      <span>{text}</span>
      {opt !== undefined && <span className="text-xs font-normal text-oboya-blue-dark/60">{opt ? t("required") : t("optional")}</span>}
    </Label>
  );

  return (
    <form className="space-y-5" noValidate onSubmit={(e) => { e.preventDefault(); if (canEdit) void save(); }}>
      {!canEdit && <p className="rounded-xl bg-oboya-soft-white p-3 text-sm text-oboya-blue-dark/80">{t("readOnly")}</p>}
      <section className={CARD_CLASS}>
        <dl className="mb-4 text-sm">
          <dt className="text-oboya-blue-dark/60">{t("country")}</dt>
          <dd className="font-medium text-oboya-blue-dark">{country(company.countryCode)}</dd>
          <dd className="text-xs text-oboya-blue-dark/60">{t("countryHint")}</dd>
        </dl>
        <div className="space-y-4">
          {rule.accountTypes.length > 1 && (
            <fieldset id="acct-accountType" tabIndex={-1} className="grid grid-cols-2 gap-2" disabled={!canEdit}>
              <legend className="mb-1 text-sm font-medium">{t("accountType")}</legend>
              {rule.accountTypes.map((v) => (
                <label key={v} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm ${accountType === v ? "border-oboya-blue bg-oboya-soft-white" : "border-input"}`}>
                  <input type="radio" name={`${uid}-type`} checked={accountType === v} onChange={() => setAccountType(v)} className="accent-[var(--oboya-blue)]" />
                  {t(`types.${v}`)}
                </label>
              ))}
            </fieldset>
          )}
          <div className="space-y-1.5">
            {label("acct-legalName", individual ? t("legalNameIndividual") : t("legalName"))}
            <Input id="acct-legalName" value={legalName} onChange={(e) => setLegalName(e.target.value)} disabled={!canEdit} maxLength={200}
              autoComplete="organization" aria-invalid={(touched.all || touched.legalName) && !legalName.trim() ? true : undefined} onBlur={() => setTouched((s) => ({ ...s, legalName: true }))} className={FIELD_CLASS} />
          </div>
          {!individual && (
            <>
              <div className="space-y-1.5">
                {label("acct-tradeName", t("tradeName"))}
                <Input id="acct-tradeName" value={tradeName} onChange={(e) => setTradeName(e.target.value)} disabled={!canEdit} maxLength={200} className={FIELD_CLASS} />
              </div>
              <div className="space-y-1.5">
                {label("acct-website", t("website"))}
                <Input id="acct-website" type="url" inputMode="url" autoComplete="url" value={website} onChange={(e) => setWebsite(e.target.value)} disabled={!canEdit} maxLength={300} aria-invalid={serverFields.includes("website") || undefined} className={FIELD_CLASS} />
              </div>
            </>
          )}
          <div className="space-y-1.5">
            {label("acct-phone", t("phone"))}
            <Input id="acct-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} disabled={!canEdit}
              placeholder={example} aria-invalid={phoneBad || serverFields.includes("phone") || undefined} aria-describedby="acct-phone-hint" className={FIELD_CLASS} />
            <p id="acct-phone-hint" className={`text-xs ${phoneBad ? "font-medium text-oboya-orange" : "text-oboya-blue-dark/60"}`}>{t("phoneHint", { example })}</p>
          </div>
        </div>
      </section>

      <section className={CARD_CLASS} aria-labelledby="acct-docs-title">
        <h2 id="acct-docs-title" className="text-base font-semibold text-oboya-blue-dark">{t("documentsTitle")}</h2>
        <p className="mt-1 text-sm text-oboya-blue-dark/70">{t("documentsLead", { country: country(company.countryCode) })}</p>
        <div className="mt-4 space-y-4">
          {docRules.map((d) => {
            const st = docState(d.id);
            const show = touched[d.id] || touched.all || serverFields.includes(`document:${d.id}`) || serverFields.includes("document");
            const bad = (st === "invalid" && show) || serverFields.includes(`document:${d.id}`);
            return (
              <div key={`${accountType}-${d.id}`} className="space-y-1.5">
                {label(`acct-doc-${d.id}`, td(d.labelKey as "cnpj"), d.required !== false)}
                <Input
                  id={`acct-doc-${d.id}`} value={docs[d.id] ?? ""} disabled={!canEdit} maxLength={d.maxLength + 6}
                  autoCapitalize="characters" autoComplete="off" spellCheck={false} inputMode={d.id === "cnpj" ? "text" : d.id === "cpf" ? "numeric" : undefined}
                  aria-invalid={bad || undefined} aria-describedby={`acct-doc-${d.id}-msg`}
                  onChange={(e) => {
                    const v = e.target.value;
                    setDocs((s) => ({ ...s, [d.id]: PROGRESSIVE.has(d.id) ? d.mask(d.normalize(v)) : v }));
                  }}
                  onBlur={() => {
                    setTouched((s) => ({ ...s, [d.id]: true }));
                    setDocs((s) => (s[d.id]?.trim() ? { ...s, [d.id]: d.mask(d.normalize(s[d.id])) } : s));
                  }}
                  className={FIELD_CLASS}
                />
                <p id={`acct-doc-${d.id}-msg`} aria-live="polite" className={`min-h-4 text-xs ${bad ? "font-medium text-oboya-orange" : "text-oboya-green"}`}>
                  {bad ? t("invalid") : st === "valid" ? t("valid") : ""}
                </p>
                {d.taxIdType === "other" && d.storage === "tax_id" && (
                  <div className="space-y-1.5">
                    {label("acct-taxIdLabel", t("taxIdLabel"))}
                    <Input id="acct-taxIdLabel" value={taxIdLabel} onChange={(e) => setTaxIdLabel(e.target.value)} disabled={!canEdit} maxLength={40} className={FIELD_CLASS} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <div aria-live="polite" role="status" className="min-h-5 text-sm">
        {message && <p className={message.kind === "ok" ? "font-medium text-oboya-green" : "font-medium text-oboya-orange"}>{message.text}</p>}
        {backTo && message?.kind === "ok" && <BackToCheckout href={backTo} />}
      </div>
      {canEdit && (
        <Button type="submit" disabled={busy} className={`${PRIMARY_BTN} w-full sm:w-auto`}>
          {busy ? t("saving") : t("save")}
        </Button>
      )}
    </form>
  );
}
