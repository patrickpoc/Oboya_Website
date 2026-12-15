"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { ProductPatch } from "@/components/admin/marketplace/ProductEditorForm";
import { RegistrationSection } from "@/components/admin/marketplace/RegistrationSection";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import { computeVolumeM3, type LogisticsDims, type ProductLogistics } from "@/lib/shop/product-logistics";

interface Props {
  product: CmsProduct;
  onUpdate: (patch: ProductPatch) => void;
}

type Tier = "unit" | "case" | "pallet";
type Loose = Record<string, unknown>;

/** Number input that keeps what the user types ("1." stays "1.") and stores the parsed value. */
function NumField({
  label,
  value,
  onChange,
  step = "any",
}: {
  label: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  step?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft !== null && Number(draft) === value ? draft : (value ?? "").toString();
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Input
        type="number"
        inputMode="decimal"
        min={0}
        step={step}
        value={shown}
        onChange={(event) => {
          const raw = event.target.value;
          setDraft(raw);
          onChange(raw === "" || !Number.isFinite(Number(raw)) ? undefined : Number(raw));
        }}
      />
    </div>
  );
}

function LogisticsFields({
  value,
  onChange,
}: {
  value: ProductLogistics;
  onChange: (next: ProductLogistics) => void;
}) {
  const t = useTranslations("admin.products.editor");
  const setTier = (tier: Tier, key: string, v: unknown) => {
    const current = { ...((value[tier] ?? {}) as Loose) };
    if (v === undefined || v === "") delete current[key];
    else current[key] = v;
    onChange({ ...value, [tier]: current });
  };
  const dims = (tier: Tier) => {
    const d = (value[tier] ?? {}) as LogisticsDims & Loose;
    const volume = computeVolumeM3(d);
    return (
      <RegistrationSection key={tier} title={t(`logistics.${tier}`)} description={t(`logistics.${tier}Hint`)}>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <NumField label={t("logistics.lengthCm")} value={d.lengthCm} onChange={(v) => setTier(tier, "lengthCm", v)} />
          <NumField label={t("logistics.widthCm")} value={d.widthCm} onChange={(v) => setTier(tier, "widthCm", v)} />
          <NumField label={t("logistics.heightCm")} value={d.heightCm} onChange={(v) => setTier(tier, "heightCm", v)} />
          <NumField label={t("logistics.grossKg")} value={d.grossWeightKg} onChange={(v) => setTier(tier, "grossWeightKg", v)} />
          <NumField label={t("logistics.netKg")} value={d.netWeightKg} onChange={(v) => setTier(tier, "netWeightKg", v)} />
          <div className="space-y-1">
            <Label className="text-xs">{t("logistics.volume")}</Label>
            <p className="flex h-8 items-center text-sm font-medium text-oboya-blue-dark">
              {volume === null ? "—" : `${volume} m³`}
            </p>
          </div>
          {tier === "case" ? (
            <NumField
              label={t("logistics.unitsPerCase")}
              step="1"
              value={d.unitsPerCase as number | undefined}
              onChange={(v) => setTier("case", "unitsPerCase", v)}
            />
          ) : null}
          {tier === "pallet" ? (
            <>
              <NumField
                label={t("logistics.casesPerPallet")}
                step="1"
                value={d.casesPerPallet as number | undefined}
                onChange={(v) => setTier("pallet", "casesPerPallet", v)}
              />
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs">{t("logistics.palletType")}</Label>
                <Input
                  maxLength={60}
                  value={(d.palletType as string | undefined) ?? ""}
                  placeholder={t("logistics.palletTypePlaceholder")}
                  onChange={(event) => setTier("pallet", "palletType", event.target.value)}
                />
              </div>
              <label className="flex items-center gap-2 pt-5 text-sm">
                <Checkbox
                  checked={d.stackable === true}
                  onCheckedChange={(checked) => setTier("pallet", "stackable", checked === true)}
                />
                {t("logistics.stackable")}
              </label>
            </>
          ) : null}
        </div>
      </RegistrationSection>
    );
  };
  return (
    <div className="space-y-5">
      {(["unit", "case", "pallet"] as const).map(dims)}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label className="text-xs">{t("logistics.hsCode")}</Label>
          <Input
            value={value.hsCode ?? ""}
            placeholder="3917.40.00"
            maxLength={13}
            onChange={(event) => onChange({ ...value, hsCode: event.target.value || undefined })}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">{t("logistics.originIso")}</Label>
          <Input
            value={value.countryOfOrigin ?? ""}
            placeholder="BR"
            maxLength={2}
            onChange={(event) =>
              onChange({ ...value, countryOfOrigin: event.target.value.toUpperCase() || undefined })
            }
          />
        </div>
      </div>
    </div>
  );
}

export function ProductLogisticsCard({ product, onUpdate }: Props) {
  const t = useTranslations("admin.products.editor");
  const variants = product.colorVariants ?? [];
  return (
    <Card>
      <CardHeader className="pb-4">
        <CardTitle>{t("logistics.title")}</CardTitle>
        <CardDescription>{t("logistics.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <LogisticsFields
          value={product.logistics ?? {}}
          onChange={(logistics) => onUpdate({ logistics })}
        />
        {variants.length > 0 ? (
          <RegistrationSection title={t("logistics.overridesTitle")} description={t("logistics.overridesHint")}>
            <div className="space-y-3">
              {variants.map((variant) => (
                <details key={variant.id} className="rounded-lg border border-border/60 p-3">
                  <summary className="cursor-pointer text-sm font-medium">
                    {variant.sku || variant.name || variant.id}
                  </summary>
                  <div className="pt-4">
                    <LogisticsFields
                      value={variant.logistics ?? {}}
                      onChange={(logistics) =>
                        onUpdate((current) => ({
                          colorVariants: (current.colorVariants ?? []).map((v) =>
                            v.id === variant.id ? { ...v, logistics } : v
                          ),
                        }))
                      }
                    />
                  </div>
                </details>
              ))}
            </div>
          </RegistrationSection>
        ) : null}
      </CardContent>
    </Card>
  );
}
