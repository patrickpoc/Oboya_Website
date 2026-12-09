"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { FilterSelect } from "@/components/admin/common";
import { WORLD_COUNTRIES } from "@/lib/contact/world-countries";
import type { CustomerListQuery } from "@/lib/cms/customers/list-query";

export type CustomerFilterValues = Pick<
  CustomerListQuery,
  "country" | "type" | "status" | "completeness" | "hasOrders" | "from" | "to"
>;

type Props = {
  values: CustomerFilterValues;
  onChange: (patch: Partial<CustomerFilterValues>) => void;
  /** Stack vertically (mobile sheet) instead of inline chips. */
  stacked?: boolean;
};

const dateClass = "h-8 rounded-md border border-border/70 bg-white px-2 text-xs text-oboya-blue-dark";

/** The six scalar filters of the customers list; shared by the desktop toolbar and the mobile sheet. */
export function CustomerFilters({ values, onChange, stacked }: Props) {
  const t = useTranslations("admin.customers.filters");
  const tType = useTranslations("admin.customers.type");
  const tStatus = useTranslations("admin.customers.status");
  const countries = useMemo(() => WORLD_COUNTRIES.map((c) => ({ value: c.code, label: `${c.name} (${c.code})` })), []);

  return (
    <div className={stacked ? "flex flex-col gap-3 [&>label]:justify-between" : "contents"}>
      <FilterSelect label={t("country")} value={values.country} onChange={(country) => onChange({ country })} options={countries} />
      <FilterSelect
        label={t("type")}
        value={values.type}
        onChange={(type) => onChange({ type: type as CustomerFilterValues["type"] })}
        options={[
          { value: "company", label: tType("company") },
          { value: "individual", label: tType("individual") },
        ]}
      />
      <FilterSelect
        label={t("status")}
        value={values.status}
        onChange={(status) => onChange({ status: status as CustomerFilterValues["status"] })}
        options={[
          { value: "active", label: tStatus("active") },
          { value: "blocked", label: tStatus("blocked") },
        ]}
      />
      <FilterSelect
        label={t("completeness")}
        value={values.completeness}
        onChange={(completeness) => onChange({ completeness: completeness as CustomerFilterValues["completeness"] })}
        options={[
          { value: "complete", label: t("complete") },
          { value: "incomplete", label: t("incomplete") },
        ]}
      />
      <FilterSelect
        label={t("hasOrders")}
        value={values.hasOrders}
        onChange={(hasOrders) => onChange({ hasOrders: hasOrders as CustomerFilterValues["hasOrders"] })}
        options={[
          { value: "open", label: t("hasOrdersOpen") },
          { value: "any", label: t("hasOrdersAny") },
          { value: "none", label: t("hasOrdersNone") },
        ]}
      />
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className="whitespace-nowrap">{t("from")}</span>
        <input type="date" value={values.from} onChange={(e) => onChange({ from: e.target.value })} className={dateClass} />
      </label>
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className="whitespace-nowrap">{t("to")}</span>
        <input type="date" value={values.to} onChange={(e) => onChange({ to: e.target.value })} className={dateClass} />
      </label>
    </div>
  );
}
