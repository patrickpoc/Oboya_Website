"use client";

import { PhoneInput } from "@/components/ui/phone-input";
import { MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAccountFormat } from "@/components/account/use-account-format";
import { useRouter } from "@/i18n/navigation";
import { useAccountSummary } from "@/hooks/useAccountSummary";
import { getCountryRule, validateAddress } from "@/lib/account/countries";
import type { AddressKind, CustomerAddress } from "@/lib/account/types";
import { BackToCheckout } from "./BackToCheckout";
import { accountRequest, CARD_CLASS, FIELD_CLASS, focusField, PRIMARY_BTN, SECONDARY_BTN, SELECT_CLASS } from "./api";

type Draft = {
  id: string | null; kind: AddressKind; label: string; recipientName: string; line1: string; line2: string; district: string;
  city: string; stateCode: string; postalCode: string; phone: string; isDefaultBilling: boolean; isDefaultShipping: boolean;
};
const EMPTY: Draft = {
  id: null, kind: "both", label: "", recipientName: "", line1: "", line2: "", district: "", city: "", stateCode: "", postalCode: "",
  phone: "", isDefaultBilling: false, isDefaultShipping: false,
};
const toDraft = (a: CustomerAddress): Draft => ({
  id: a.id, kind: a.kind, label: a.label ?? "", recipientName: a.recipientName ?? "", line1: a.line1, line2: a.line2 ?? "",
  district: a.district ?? "", city: a.city, stateCode: a.stateCode ?? "", postalCode: a.postalCode ?? "", phone: a.phoneE164 ?? "",
  isDefaultBilling: a.isDefaultBilling, isDefaultShipping: a.isDefaultShipping,
});

/** Address book in the company country's format (postal pattern, state list, district). Buyers and above can edit. */
export function AddressBook({
  addresses, countryCode, canEdit, openNew, backTo,
}: { addresses: CustomerAddress[]; countryCode: string; canEdit: boolean; openNew: boolean; backTo?: string }) {
  const t = useTranslations("account.addresses");
  const { country } = useAccountFormat();
  const router = useRouter();
  const { refresh } = useAccountSummary();
  const rule = getCountryRule(countryCode);
  const [draft, setDraft] = useState<Draft | null>(openNew && canEdit && !addresses.some((a) => a.kind !== "shipping") ? EMPTY : null);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [serverFields, setServerFields] = useState<string[]>([]);

  useEffect(() => {
    if (draft) setTimeout(() => focusField("addr-line1"), 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.id, draft === null]);

  const states = rule.address.states;
  const invalid = draft ? new Set([...validateAddress(rule, { ...draft, countryCode }), ...serverFields]) : new Set<string>();
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));
  const err = (k: string) => (submitted || serverFields.includes(k)) && invalid.has(k);
  const done = (text: string) => {
    setDraft(null);
    setSubmitted(false);
    setConfirmId(null);
    setMessage({ kind: "ok", text });
    void refresh();
    router.refresh();
  };
  const fail = (res: Awaited<ReturnType<typeof accountRequest>>) => {
    setServerFields(res.data.fields ?? []);
    const key = res.data.error && res.data.error in (t.raw("errors") as object) ? res.data.error : "generic";
    setMessage({ kind: "error", text: t(`errors.${key}` as "errors.generic") });
  };

  async function save() {
    if (!draft) return;
    setSubmitted(true);
    setMessage(null);
    setServerFields([]);
    if (invalid.size) {
      focusField(`addr-${[...invalid][0]}`);
      return;
    }
    setBusy(true);
    const res = await accountRequest(draft.id ? "PATCH" : "POST", draft.id ? `/api/account/addresses/${draft.id}` : "/api/account/addresses", draft);
    setBusy(false);
    if (res.ok) done(t("saved"));
    else fail(res);
  }

  async function remove(id: string) {
    setBusy(true);
    const res = await accountRequest("DELETE", `/api/account/addresses/${id}`);
    setBusy(false);
    if (res.ok) done(t("deleted"));
    else fail(res);
  }

  const text = (k: keyof Draft & string, label: string, extra: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`addr-${k}`}>{label}</Label>
      <Input id={`addr-${k}`} value={draft![k] as string} onChange={(e) => set(k, e.target.value as never)} aria-invalid={err(k) || undefined} className={FIELD_CLASS} {...extra} />
      {err(k) && <p className="text-xs font-medium text-oboya-orange">{t("fieldInvalid")}</p>}
    </div>
  );

  return (
    <div className="space-y-4">
      {!canEdit && <p className="rounded-xl bg-oboya-soft-white p-3 text-sm text-oboya-blue-dark/80">{t("readOnly")}</p>}
      <div aria-live="polite" role="status" className="min-h-5 text-sm">
        {message && <p className={message.kind === "ok" ? "font-medium text-oboya-green" : "font-medium text-oboya-orange"}>{message.text}</p>}
        {backTo && message?.kind === "ok" && <BackToCheckout href={backTo} />}
      </div>

      {addresses.length === 0 && !draft ? (
        <div className="rounded-2xl border border-dashed border-border bg-white p-6 text-center">
          <p className="font-semibold text-oboya-blue-dark">{t("empty.title")}</p>
          <p className="mt-1 text-sm text-oboya-blue-dark/70">{t("empty.body")}</p>
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {addresses.map((a) => (
            <li key={a.id} className={`${CARD_CLASS} min-w-0 !p-4`}>
              <div className="flex items-start gap-3">
                <MapPin className="mt-0.5 size-5 shrink-0 text-oboya-blue" aria-hidden />
                <div className="min-w-0 flex-1 text-sm text-oboya-blue-dark">
                  <p className="font-semibold break-words">{a.label || t(`kinds.${a.kind}`)}</p>
                  {a.recipientName && <p className="break-words">{a.recipientName}</p>}
                  <p className="break-words">{a.line1}{a.line2 ? `, ${a.line2}` : ""}</p>
                  <p className="break-words">{[a.district, a.city, a.stateCode, a.postalCode].filter(Boolean).join(" · ")}</p>
                  <p className="text-oboya-blue-dark/60">{country(a.countryCode)}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <span className="rounded-full bg-oboya-soft-white px-2 py-0.5 text-xs">{t(`kinds.${a.kind}`)}</span>
                    {a.isDefaultBilling && <span className="rounded-full bg-oboya-green/15 px-2 py-0.5 text-xs text-oboya-blue-dark">{t("defaultBilling")}</span>}
                    {a.isDefaultShipping && <span className="rounded-full bg-oboya-green/15 px-2 py-0.5 text-xs text-oboya-blue-dark">{t("defaultShipping")}</span>}
                  </div>
                </div>
              </div>
              {canEdit && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {confirmId === a.id ? (
                    <>
                      <p className="w-full text-sm">{t("deleteConfirm")}</p>
                      <Button type="button" disabled={busy} onClick={() => void remove(a.id)} className="h-11 rounded-full bg-oboya-orange px-4 text-white hover:bg-oboya-orange/90">{t("confirmYes")}</Button>
                      <Button type="button" variant="outline" onClick={() => setConfirmId(null)} className={SECONDARY_BTN}>{t("cancel")}</Button>
                    </>
                  ) : (
                    <>
                      <Button type="button" variant="outline" onClick={() => { setDraft(toDraft(a)); setSubmitted(false); setServerFields([]); }} className={SECONDARY_BTN}>
                        <Pencil className="size-4" aria-hidden />{t("edit")}
                      </Button>
                      <Button type="button" variant="outline" onClick={() => setConfirmId(a.id)} className={SECONDARY_BTN}>
                        <Trash2 className="size-4" aria-hidden />{t("delete")}
                      </Button>
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {canEdit && !draft && (
        <Button type="button" onClick={() => { setDraft(EMPTY); setSubmitted(false); setServerFields([]); setMessage(null); }} className={`${PRIMARY_BTN} w-full sm:w-auto`}>
          <Plus className="size-4" aria-hidden />{t("add")}
        </Button>
      )}

      {draft && (
        <form noValidate className={`${CARD_CLASS} space-y-4`} aria-labelledby="addr-form-title" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <h2 id="addr-form-title" className="text-base font-semibold text-oboya-blue-dark">{draft.id ? t("formTitleEdit") : t("formTitleNew")}</h2>
          <div className="space-y-1.5">
            <Label htmlFor="addr-kind">{t("fields.kind")}</Label>
            <select id="addr-kind" value={draft.kind} onChange={(e) => setDraft((d) => d && ({ ...d, kind: e.target.value as AddressKind, isDefaultBilling: e.target.value === "shipping" ? false : d.isDefaultBilling, isDefaultShipping: e.target.value === "billing" ? false : d.isDefaultShipping }))} className={SELECT_CLASS}>
              {(["both", "billing", "shipping"] as const).map((k) => <option key={k} value={k}>{t(`kinds.${k}`)}</option>)}
            </select>
          </div>
          {text("label", t("fields.label"), { maxLength: 80 })}
          {text("recipientName", t("fields.recipientName"), { maxLength: 200, autoComplete: "name" })}
          {text("line1", t("fields.line1"), { maxLength: 200, autoComplete: "address-line1" })}
          {text("line2", t("fields.line2"), { maxLength: 200, autoComplete: "address-line2" })}
          {rule.address.districtField && text("district", t("fields.district"), { maxLength: 120 })}
          <div className="grid gap-4 sm:grid-cols-2">
            {text("city", t("fields.city"), { maxLength: 120, autoComplete: "address-level2" })}
            {text("postalCode", t("fields.postalCode"), { maxLength: 20, autoComplete: "postal-code", inputMode: ["BR", "US", "CN", "MX"].includes(rule.code) ? "numeric" : "text" })}
          </div>
          {states === "free" ? (
            text("stateCode", t("fields.stateFree"), { maxLength: 40, autoComplete: "address-level1" })
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="addr-stateCode">{t("fields.state")}</Label>
              <select id="addr-stateCode" value={draft.stateCode} onChange={(e) => set("stateCode", e.target.value)} aria-invalid={err("stateCode") || undefined} className={SELECT_CLASS} autoComplete="address-level1">
                <option value="">{t("fields.stateSelect")}</option>
                {states.map((s) => <option key={s.code} value={s.code}>{s.code} - {s.name}</option>)}
              </select>
              {err("stateCode") && <p className="text-xs font-medium text-oboya-orange">{t("fieldInvalid")}</p>}
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="addr-phone">{t("fields.phone")}</Label>
            <PhoneInput id="addr-phone" value={draft.phone} onChange={(v) => set("phone", v)} defaultCountry={countryCode} aria-invalid={err("phone") || undefined} />
            {err("phone") && <p className="text-xs font-medium text-oboya-orange">{t("fieldInvalid")}</p>}
          </div>
          <div className="space-y-2">
            {draft.kind !== "shipping" && (
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input type="checkbox" checked={draft.isDefaultBilling} onChange={(e) => set("isDefaultBilling", e.target.checked)} className="size-5 accent-[var(--oboya-blue)]" />
                {t("fields.isDefaultBilling")}
              </label>
            )}
            {draft.kind !== "billing" && (
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input type="checkbox" checked={draft.isDefaultShipping} onChange={(e) => set("isDefaultShipping", e.target.checked)} className="size-5 accent-[var(--oboya-blue)]" />
                {t("fields.isDefaultShipping")}
              </label>
            )}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button type="button" variant="outline" onClick={() => { setDraft(null); setSubmitted(false); }} className={SECONDARY_BTN}>{t("cancel")}</Button>
            <Button type="submit" disabled={busy} className={PRIMARY_BTN}>{busy ? t("saving") : t("save")}</Button>
          </div>
        </form>
      )}
    </div>
  );
}
