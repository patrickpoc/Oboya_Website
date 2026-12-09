"use client";

import { PhoneInput } from "@/components/ui/phone-input";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Can } from "@/components/admin/permissions/Can";
import { EmptyState, ErrorState, ListSkeleton, StatusPill } from "@/components/admin/common";
import { FormDrawer } from "@/components/admin/forms/FormDrawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAdmin } from "@/contexts/AdminContext";
import { getCountryRule } from "@/lib/account/countries/registry";
import type { AddressKind, CustomerAddress } from "@/lib/account/types";
import type { AdminAddressInput, AdminCustomerDetail } from "@/lib/cms/customers/types";
import { apiJson, cardClass, inputClass, useCustomerSection } from "../shared";

type Props = { customer: AdminCustomerDetail; onChanged: () => void };

const blank = (countryCode: string): AdminAddressInput => ({
  label: null, kind: "both", recipientName: null, line1: "", line2: null, district: null, city: "", stateCode: null,
  postalCode: null, countryCode, phoneE164: null, isDefaultBilling: false, isDefaultShipping: false,
});

export function AddressesTab({ customer, onChanged }: Props) {
  const t = useTranslations("admin.customers.detail.addresses");
  const tCommon = useTranslations("admin.common");
  const { can } = useAdmin();
  const canEdit = can("customers", "edit");
  const rule = useMemo(() => getCountryRule(customer.countryCode), [customer.countryCode]);
  const section = useCustomerSection<{ addresses: CustomerAddress[] }>(`/api/cms/customers/${customer.id}/addresses`);
  const [editing, setEditing] = useState<{ id?: string; draft: AdminAddressInput } | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const url = `/api/cms/customers/${customer.id}/addresses${editing.id ? `/${editing.id}` : ""}`;
      await apiJson(url, { method: editing.id ? "PATCH" : "POST", body: JSON.stringify(editing.draft) });
      toast.success(t("saved"));
      setEditing(null);
      section.reload();
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (address: CustomerAddress) => {
    if (!confirm(t("deleteConfirm"))) return;
    try {
      await apiJson(`/api/cms/customers/${customer.id}/addresses/${address.id}`, { method: "DELETE" });
      toast.success(t("deleted"));
      section.reload();
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tCommon("deleteFailed"));
    }
  };

  const toDraft = (a: CustomerAddress): AdminAddressInput => ({
    label: a.label, kind: a.kind, recipientName: a.recipientName, line1: a.line1, line2: a.line2, district: a.district,
    city: a.city, stateCode: a.stateCode, postalCode: a.postalCode, countryCode: a.countryCode, phoneE164: a.phoneE164,
    isDefaultBilling: a.isDefaultBilling, isDefaultShipping: a.isDefaultShipping,
  });

  if (section.loading) return <ListSkeleton rows={2} />;
  if (section.error || !section.data) return <ErrorState message={section.error ?? undefined} onRetry={section.reload} />;
  const addresses = section.data.addresses;
  const d = editing?.draft;
  const set = (patch: Partial<AdminAddressInput>) => editing && setEditing({ ...editing, draft: { ...editing.draft, ...patch } });

  return (
    <section className={`${cardClass} p-5`}>
      <header className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-oboya-blue-dark">{t("title")}</h2>
        <Can module="customers" action="edit">
          <Button size="sm" className="h-8 gap-1.5 rounded-full bg-oboya-green text-xs hover:bg-oboya-green/90" onClick={() => setEditing({ draft: blank(customer.countryCode) })}>
            <Plus className="size-3.5" /> {t("add")}
          </Button>
        </Can>
      </header>

      {addresses.length === 0 ? (
        <EmptyState icon={MapPin} title={t("empty")} />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {addresses.map((a) => (
            <li key={a.id} className="flex flex-col rounded-xl border border-border/60 p-4 text-sm">
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                <StatusPill tone="neutral" size="xs">{t(`kinds.${a.kind}`)}</StatusPill>
                {a.isDefaultBilling ? <StatusPill tone="brand" size="xs">{t("defaultBilling")}</StatusPill> : null}
                {a.isDefaultShipping ? <StatusPill tone="info" size="xs">{t("defaultShipping")}</StatusPill> : null}
                {a.label ? <span className="ml-auto text-xs text-muted-foreground">{a.label}</span> : null}
              </div>
              <address className="flex-1 not-italic leading-snug text-oboya-blue-dark">
                {a.recipientName ? <p className="font-medium">{a.recipientName}</p> : null}
                <p>{a.line1}</p>
                {a.line2 ? <p>{a.line2}</p> : null}
                <p>
                  {[a.district, a.city, a.stateCode].filter(Boolean).join(", ")}
                  {a.postalCode ? ` ${a.postalCode}` : ""}
                </p>
                <p className="text-xs text-muted-foreground">{a.countryCode}{a.phoneE164 ? ` · ${a.phoneE164}` : ""}</p>
              </address>
              {canEdit ? (
                <div className="mt-3 flex justify-end gap-1 border-t border-border/60 pt-2">
                  <button type="button" aria-label={t("edit")} title={t("edit")} onClick={() => setEditing({ id: a.id, draft: toDraft(a) })} className="inline-flex size-8 items-center justify-center rounded-md text-oboya-blue-dark/60 hover:bg-oboya-soft-white">
                    <Pencil className="size-4" />
                  </button>
                  <button type="button" aria-label={tCommon("delete")} title={tCommon("delete")} onClick={() => void remove(a)} className="inline-flex size-8 items-center justify-center rounded-md text-oboya-blue-dark/60 hover:bg-oboya-soft-white hover:text-oboya-orange">
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <FormDrawer
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? t("edit") : t("add")}
        footer={
          <div className="flex gap-2">
            <Button disabled={saving} className="rounded-full bg-oboya-green hover:bg-oboya-green/90" onClick={() => void save()}>
              {saving ? tCommon("saving") : tCommon("save")}
            </Button>
            <Button variant="outline" className="rounded-full" onClick={() => setEditing(null)}>{tCommon("cancel")}</Button>
          </div>
        }
      >
        {d ? (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <F label={t("label")}><Input value={d.label ?? ""} maxLength={80} onChange={(e) => set({ label: e.target.value || null })} /></F>
              <F label={t("kind")}>
                <select value={d.kind} onChange={(e) => set({ kind: e.target.value as AddressKind })} className={inputClass}>
                  {(["both", "billing", "shipping"] as AddressKind[]).map((k) => <option key={k} value={k}>{t(`kinds.${k}`)}</option>)}
                </select>
              </F>
            </div>
            <F label={t("recipient")}><Input value={d.recipientName ?? ""} maxLength={200} onChange={(e) => set({ recipientName: e.target.value || null })} /></F>
            <F label={t("line1")}><Input value={d.line1} required maxLength={200} onChange={(e) => set({ line1: e.target.value })} /></F>
            {rule.address.lines === 2 ? <F label={t("line2")}><Input value={d.line2 ?? ""} maxLength={200} onChange={(e) => set({ line2: e.target.value || null })} /></F> : null}
            <div className="grid gap-4 sm:grid-cols-2">
              {rule.address.districtField ? <F label={t("district")}><Input value={d.district ?? ""} maxLength={120} onChange={(e) => set({ district: e.target.value || null })} /></F> : null}
              <F label={t("city")}><Input value={d.city} required maxLength={120} onChange={(e) => set({ city: e.target.value })} /></F>
              <F label={t("state")}>
                {rule.address.states === "free" ? (
                  <Input value={d.stateCode ?? ""} maxLength={40} onChange={(e) => set({ stateCode: e.target.value || null })} />
                ) : (
                  <select value={d.stateCode ?? ""} onChange={(e) => set({ stateCode: e.target.value || null })} className={inputClass}>
                    <option value="">—</option>
                    {rule.address.states.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
                  </select>
                )}
              </F>
              <F label={t("postalCode")}><Input value={d.postalCode ?? ""} maxLength={20} inputMode="numeric" onChange={(e) => set({ postalCode: e.target.value || null })} /></F>
              <F label={t("phone")}><PhoneInput value={d.phoneE164 ?? ""} defaultCountry={d.countryCode || customer.countryCode} onChange={(v) => set({ phoneE164: v || null })} className="[&_button]:h-9 [&_input]:h-9 [&_input]:text-sm" /></F>
            </div>
            <div className="flex flex-wrap gap-4 text-sm text-oboya-blue-dark">
              {d.kind !== "shipping" ? (
                <label className="flex items-center gap-2"><input type="checkbox" checked={d.isDefaultBilling} onChange={(e) => set({ isDefaultBilling: e.target.checked })} /> {t("defaultBilling")}</label>
              ) : null}
              {d.kind !== "billing" ? (
                <label className="flex items-center gap-2"><input type="checkbox" checked={d.isDefaultShipping} onChange={(e) => set({ isDefaultShipping: e.target.checked })} /> {t("defaultShipping")}</label>
              ) : null}
            </div>
          </div>
        ) : null}
      </FormDrawer>
    </section>
  );
}

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}
