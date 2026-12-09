"use client";

import { PhoneInput } from "@/components/ui/phone-input";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, CircleDashed, Copy, Eye, EyeOff, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Can } from "@/components/admin/permissions/Can";
import { StatusPill } from "@/components/admin/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAdmin } from "@/contexts/AdminContext";
import { documentsFor, getCountryRule, maskTaxId, type DocumentRule } from "@/lib/account/countries/registry";
import type { AdminCustomerDetail } from "@/lib/cms/customers/types";
import { getWorldCountryByCode } from "@/lib/contact/world-countries";
import { apiJson, cardClass } from "../shared";

type Props = { customer: AdminCustomerDetail; onUpdated: (customer: AdminCustomerDetail) => void };

type Draft = {
  legalName: string; tradeName: string; website: string; phoneE164: string; defaultCurrency: string; crmAccountId: string;
  taxId: string; documentId: string; registration: Record<string, string>;
};

export function CompanyTab({ customer, onUpdated }: Props) {
  const t = useTranslations("admin.customers.detail.company");
  const tDocs = useTranslations("admin.customers.documents");
  const tType = useTranslations("admin.customers.type");
  const tActions = useTranslations("admin.customers.actions");
  const tCommon = useTranslations("admin.common");
  const { can } = useAdmin();
  const canEdit = can("customers", "edit");

  const rule = useMemo(() => getCountryRule(customer.countryCode), [customer.countryCode]);
  const docs = useMemo(() => documentsFor(rule, customer.accountType), [rule, customer.accountType]);
  const primaryDoc = docs.find((d) => d.storage === "tax_id");
  const extraDocs = docs.filter((d) => d.storage === "registration");

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  const startEdit = () => {
    setDraft({
      legalName: customer.legalName,
      tradeName: customer.tradeName ?? "",
      website: customer.website ?? "",
      phoneE164: customer.phoneE164 ?? "",
      defaultCurrency: customer.defaultCurrency ?? "",
      crmAccountId: customer.crmAccountId ?? "",
      taxId: "",
      documentId: primaryDoc?.id ?? "",
      registration: { ...customer.registration },
    });
    setEditing(true);
  };

  const reveal = async () => {
    if (revealed !== null) {
      setRevealed(null);
      return;
    }
    try {
      const data = await apiJson<{ taxId: string | null }>(`/api/cms/customers/${customer.id}/reveal`, { method: "POST", body: "{}" });
      setRevealed(data.taxId ?? "");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("revealFailed"));
    }
  };

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(tActions("copied"));
    } catch {
      /* clipboard unavailable */
    }
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        legalName: draft.legalName,
        tradeName: draft.tradeName || null,
        website: draft.website || null,
        phoneE164: draft.phoneE164 || null,
        defaultCurrency: draft.defaultCurrency ? draft.defaultCurrency.toUpperCase() : null,
        crmAccountId: draft.crmAccountId || null,
        registration: draft.registration,
      };
      if (draft.taxId.trim()) {
        body.taxId = draft.taxId.trim();
        body.documentId = draft.documentId;
      }
      const data = await apiJson<{ customer: AdminCustomerDetail }>(`/api/cms/customers/${customer.id}`, { method: "PATCH", body: JSON.stringify(body) });
      onUpdated(data.customer);
      setEditing(false);
      setRevealed(null);
      toast.success(t("saved"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const docValue = (doc: DocumentRule): string | null =>
    doc.storage === "tax_id" ? (customer.taxIdMasked || null) : (customer.registration[doc.id] ?? null);

  const field = (label: string, value: React.ReactNode) => (
    <div>
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm text-oboya-blue-dark">{value ?? "—"}</dd>
    </div>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <section className={`${cardClass} p-5 lg:col-span-3`}>
        <header className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-oboya-blue-dark">{t("title")}</h2>
          <Can module="customers" action="edit">
            {!editing ? (
              <Button variant="outline" size="sm" className="h-8 gap-1.5 rounded-full text-xs" onClick={startEdit}>
                <Pencil className="size-3.5" /> {t("edit")}
              </Button>
            ) : null}
          </Can>
        </header>

        {!editing || !draft ? (
          <dl className="grid gap-4 sm:grid-cols-2">
            {field(t("legalName"), customer.legalName)}
            {field(t("tradeName"), customer.tradeName)}
            {field(t("country"), `${getWorldCountryByCode(customer.countryCode)?.name ?? customer.countryCode} (${customer.countryCode})`)}
            {field(t("accountType"), tType(customer.accountType))}
            {field(
              t("website"),
              customer.website ? (
                <a href={customer.website} target="_blank" rel="noreferrer noopener" className="text-oboya-blue-light hover:underline">
                  {customer.website}
                </a>
              ) : null
            )}
            {field(t("phone"), customer.phoneE164)}
            {field(t("currency"), customer.defaultCurrency)}
            {field(t("crmAccountId"), customer.crmAccountId ? <span className="font-mono text-xs">{customer.crmAccountId}</span> : null)}
          </dl>
        ) : (
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <Field label={t("legalName")}>
              <Input value={draft.legalName} required maxLength={200} onChange={(e) => setDraft({ ...draft, legalName: e.target.value })} />
            </Field>
            <Field label={t("tradeName")}>
              <Input value={draft.tradeName} maxLength={200} onChange={(e) => setDraft({ ...draft, tradeName: e.target.value })} />
            </Field>
            <Field label={t("website")}>
              <Input type="url" value={draft.website} placeholder="https://" onChange={(e) => setDraft({ ...draft, website: e.target.value })} />
            </Field>
            <Field label={t("phone")}>
              <PhoneInput value={draft.phoneE164} defaultCountry={customer.countryCode} onChange={(v) => setDraft({ ...draft, phoneE164: v })} className="[&_button]:h-9 [&_input]:h-9 [&_input]:text-sm" />
            </Field>
            <Field label={t("currency")}>
              <Input value={draft.defaultCurrency} maxLength={3} placeholder={rule.defaultCurrency} className="uppercase" onChange={(e) => setDraft({ ...draft, defaultCurrency: e.target.value })} />
            </Field>
            <Field label={t("crmAccountId")}>
              <Input value={draft.crmAccountId} maxLength={200} onChange={(e) => setDraft({ ...draft, crmAccountId: e.target.value })} />
            </Field>
            {primaryDoc ? (
              <Field label={tDocs(primaryDoc.id as "cnpj")}>
                <Input
                  value={draft.taxId}
                  maxLength={primaryDoc.maxLength}
                  placeholder={customer.taxIdMasked || "—"}
                  onChange={(e) => setDraft({ ...draft, taxId: e.target.value, documentId: primaryDoc.id })}
                />
              </Field>
            ) : null}
            {extraDocs.map((doc) => (
              <Field key={doc.id} label={tDocs(doc.id as "ie")}>
                <Input
                  value={draft.registration[doc.id] ?? ""}
                  maxLength={doc.maxLength}
                  onChange={(e) => setDraft({ ...draft, registration: { ...draft.registration, [doc.id]: e.target.value } })}
                />
              </Field>
            ))}
            <p className="text-xs text-muted-foreground sm:col-span-2">{t("frozenHint")}</p>
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" disabled={saving} className="rounded-full bg-oboya-green hover:bg-oboya-green/90">
                {saving ? tCommon("saving") : tCommon("save")}
              </Button>
              <Button type="button" variant="outline" className="rounded-full" onClick={() => setEditing(false)}>
                {tCommon("cancel")}
              </Button>
            </div>
          </form>
        )}
      </section>

      <section className={`${cardClass} p-5 lg:col-span-2`}>
        <h2 className="mb-4 text-sm font-semibold text-oboya-blue-dark">{t("documents")}</h2>
        {docs.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noDocuments")}</p>
        ) : (
          <ul className="space-y-3">
            {docs.map((doc) => {
              const value = docValue(doc);
              const isPrimary = doc.storage === "tax_id";
              const shown = isPrimary && revealed !== null ? doc.mask(revealed) : isPrimary ? value : value ? maskTaxId(value) : null;
              const required = doc.required === true || doc.required === "beforeFirstOrder";
              return (
                <li key={doc.id} className="flex items-start justify-between gap-3 rounded-xl border border-border/60 p-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-muted-foreground">{tDocs(doc.id as "cnpj")}</p>
                    <p className="mt-0.5 font-mono text-sm text-oboya-blue-dark">{shown ?? "—"}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {value ? (
                      <StatusPill tone="success" size="xs"><CheckCircle2 className="size-3" /> {t("valid")}</StatusPill>
                    ) : required ? (
                      <StatusPill tone="warning" size="xs"><CircleDashed className="size-3" /> {t("missing")}</StatusPill>
                    ) : (
                      <StatusPill tone="muted" size="xs">{tCommon("optional")}</StatusPill>
                    )}
                    {isPrimary && value && canEdit ? (
                      <>
                        <button type="button" onClick={() => void reveal()} aria-label={revealed !== null ? tActions("hide") : tActions("reveal")} title={revealed !== null ? tActions("hide") : tActions("reveal")} className="inline-flex size-8 items-center justify-center rounded-md text-oboya-blue-dark/60 hover:bg-oboya-soft-white">
                          {revealed !== null ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                        </button>
                        {revealed ? (
                          <button type="button" onClick={() => void copy(revealed)} aria-label={tActions("copy")} title={tActions("copy")} className="inline-flex size-8 items-center justify-center rounded-md text-oboya-blue-dark/60 hover:bg-oboya-soft-white">
                            <Copy className="size-4" />
                          </button>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {canEdit ? <p className="mt-3 text-xs text-muted-foreground">{t("revealHint")}</p> : null}
      </section>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}
