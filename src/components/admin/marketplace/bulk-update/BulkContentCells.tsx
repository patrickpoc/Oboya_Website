"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { BulkDescriptionDialog } from "@/components/admin/marketplace/bulk-update/BulkDescriptionDialog";
import { CellShell } from "@/components/admin/marketplace/bulk-update/BulkCellShell";
import { PRODUCT_EDITOR_SELECT_CLASS } from "@/components/admin/marketplace/product-editor.constants";
import { Input } from "@/components/ui/input";
import { bulkTextValue, swatchTypeOf, type BulkTextField } from "@/lib/cms/bulk-update/diff";
import { BULK_FIELD_LABELS } from "@/lib/cms/bulk-update/field-labels";
import {
  relatedIdsToSkus,
  resolveRelatedSkus,
  splitList,
} from "@/lib/cms/bulk-update/product-refs";
import { stripHtmlToPlainText } from "@/lib/cms/sanitize-rich-html.shared";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import type {
  BulkEditableField,
  BulkProductPatch,
  BulkUpdateCatalog,
  BulkValidationIssue,
  BulkWorkspaceRow,
} from "@/lib/cms/bulk-update/types";
import { logisticsSummary } from "@/lib/shop/product-logistics";
import { cn } from "@/lib/utils";
import { sanitizeVariationLabel } from "@/lib/shop/color-variants";

const TH =
  "whitespace-nowrap px-3 py-2.5 text-left text-[11px] font-medium uppercase tracking-wide text-oboya-blue-dark/70 border-b border-border/60";
const TD = "border-b border-border/40 px-3 py-3 align-middle";
const CONTROL = "h-9 text-sm";
const SHELL = "min-w-[9rem]";

const TEXT_GROUPS: BulkTextField[][] = [
  ["nameEn", "namePt", "nameEs", "nameZh"],
  ["shortEn", "shortPt", "shortEs", "shortZh"],
  ["descEn", "descPt", "descEs", "descZh"],
];

/** Collapsed: English only (3 columns); expanded: all four locales of name, short and long text. */
export function contentTextFields(expanded: boolean): BulkTextField[] {
  return expanded ? TEXT_GROUPS.flat() : TEXT_GROUPS.map((group) => group[0]!);
}

type ListColumn = {
  field: BulkEditableField;
  width: string;
};

const LIST_COLUMNS: ListColumn[] = [
  { field: "relatedProductIds", width: "min-w-[12rem]" },
  { field: "videos", width: "min-w-[14rem]" },
  { field: "variantSwatchType", width: "min-w-[9rem]" },
  { field: "variantSwatchLabel", width: "min-w-[7rem]" },
  { field: "defaultSwatchLabel", width: "min-w-[8rem]" },
  { field: "logistics", width: "min-w-[12rem]" },
];

export function BulkContentHeaders({ expanded }: { expanded: boolean }) {
  return (
    <>
      {contentTextFields(expanded).map((field) => (
        <th key={field} className={cn(TH, "min-w-[11rem]")}>
          {BULK_FIELD_LABELS[field]}
        </th>
      ))}
      {LIST_COLUMNS.map((column) => (
        <th key={column.field} className={cn(TH, column.width)}>
          {BULK_FIELD_LABELS[column.field]}
        </th>
      ))}
    </>
  );
}

function Dash() {
  return <span className="text-xs text-muted-foreground/50">—</span>;
}

/** Text draft committed on blur/Enter; `onCommit` returns an error message to keep the draft. */
function ListInput({
  value,
  placeholder,
  onCommit,
}: {
  value: string;
  placeholder?: string;
  onCommit: (draft: string) => string | null;
}) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const commit = () => {
    if (draft.trim() === value.trim()) {
      setError(null);
      return;
    }
    setError(onCommit(draft));
  };
  return (
    <div className="space-y-1">
      <Input
        className={cn(CONTROL, "min-w-[10rem] text-xs")}
        value={draft}
        placeholder={placeholder}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
        }}
      />
      {error ? <p className="text-[10px] font-normal text-red-700">{error}</p> : null}
    </div>
  );
}

type CellProps = {
  row: BulkWorkspaceRow;
  catalog: BulkUpdateCatalog;
  locale: string;
  issues: BulkValidationIssue[];
  expanded: boolean;
  onPatch: (productId: string, patch: BulkProductPatch, variantId?: string | null) => void;
  onSeedText: (productId: string, field: BulkTextField, value: string) => void;
};

export function BulkContentCells({ row, catalog, locale, issues, expanded, onPatch, onSeedText }: CellProps) {
  const t = useTranslations("admin.products.bulk");
  const [editing, setEditing] = useState<BulkTextField | null>(null);
  const [descState, setDescState] = useState<"loading" | "ready" | "error">("loading");
  const loadedFields = useRef(new Set<BulkTextField>());
  const productId = row.productId;

  // List rows omit long descriptions: load the full value before the dialog allows editing.
  useEffect(() => {
    if (!editing) return;
    if (loadedFields.current.has(editing)) {
      setDescState("ready");
      return;
    }
    let cancelled = false;
    setDescState("loading");
    void (async () => {
      try {
        const response = await fetch(`/api/cms/products/${productId}`, { cache: "no-store" });
        if (!response.ok) throw new Error("load failed");
        const full = (await response.json()) as CmsProduct;
        if (cancelled) return;
        loadedFields.current.add(editing);
        onSeedText(productId, editing, bulkTextValue(full, editing));
        setDescState("ready");
      } catch {
        if (!cancelled) setDescState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, productId]);
  const isParent = row.kind === "parent";
  const product = row.pending;
  const variant = isParent
    ? null
    : (product.colorVariants ?? []).find((item) => item.id === row.variantId) ?? null;
  const shell = (field: BulkEditableField, children: React.ReactNode, className = SHELL) => (
    <CellShell
      field={field}
      row={row}
      catalog={catalog}
      locale={locale}
      issues={issues}
      className={className}
    >
      {children}
    </CellShell>
  );

  return (
    <>
      {contentTextFields(expanded).map((field) => {
        if (!isParent) {
          return (
            <td key={field} className={TD}>
              <Dash />
            </td>
          );
        }
        const value = bulkTextValue(product, field);
        const isDescription = field.startsWith("desc");
        return (
          <td key={field} className={TD}>
            {shell(
              field,
              isDescription ? (
                <>
                  <button
                    type="button"
                    className="block h-9 w-full min-w-[10rem] truncate rounded-lg border border-input px-2.5 text-left text-xs hover:bg-oboya-soft-white"
                    onClick={() => setEditing(field)}
                  >
                    {value ? stripHtmlToPlainText(value).slice(0, 60) || t("editDescription") : t("editDescription")}
                  </button>
                  <BulkDescriptionDialog
                    open={editing === field}
                    onOpenChange={(open) => setEditing(open ? field : null)}
                    title={t("descriptionDialogTitle", { field: BULK_FIELD_LABELS[field] })}
                    value={value}
                    state={editing === field ? descState : "loading"}
                    onChange={(next) => onPatch(row.productId, { [field]: next })}
                  />
                </>
              ) : (
                <Input
                  className={cn(CONTROL, "min-w-[10rem]")}
                  value={value}
                  onChange={(event) => onPatch(row.productId, { [field]: event.target.value })}
                />
              )
            )}
          </td>
        );
      })}

      <td className={TD}>
        {isParent ? (
          shell(
            "relatedProductIds",
            <ListInput
              key={(product.relatedProductIds ?? []).join("|")}
              value={relatedIdsToSkus(product.relatedProductIds, catalog.productRefs).join("; ")}
              placeholder={t("relatedPlaceholder")}
              onCommit={(draft) => {
                const refs = catalog.productRefs ?? { skuToId: new Map(), idToSku: new Map() };
                const { ids, unknown } = resolveRelatedSkus(draft, refs, row.productId);
                if (unknown.length > 0) return t("unknownSkus", { skus: unknown.join(", ") });
                onPatch(row.productId, { relatedProductIds: ids });
                return null;
              }}
            />,
            "min-w-[12rem]"
          )
        ) : (
          <Dash />
        )}
      </td>
      <td className={TD}>
        {isParent ? (
          shell(
            "videos",
            <ListInput
              key={(product.videos ?? []).map((video) => video.url).join("|")}
              value={(product.videos ?? []).map((video) => video.url).join("; ")}
              placeholder={t("videoPlaceholder")}
              onCommit={(draft) => {
                onPatch(row.productId, { videoUrls: splitList(draft) });
                return null;
              }}
            />,
            "min-w-[14rem]"
          )
        ) : (
          <Dash />
        )}
      </td>
      <td className={TD}>
        {variant ? (
          shell(
            "variantSwatchType",
            <select
              className={cn(PRODUCT_EDITOR_SELECT_CLASS, CONTROL, "min-w-[8rem]")}
              value={swatchTypeOf(variant)}
              onChange={(event) =>
                onPatch(
                  row.productId,
                  { variantSwatchType: event.target.value === "label" ? "label" : "color" },
                  row.variantId
                )
              }
            >
              <option value="color">{t("swatchColor")}</option>
              <option value="label">{t("swatchVariation")}</option>
            </select>
          )
        ) : (
          <Dash />
        )}
      </td>
      <td className={TD}>
        {variant ? (
          shell(
            "variantSwatchLabel",
            <Input
              className={cn(CONTROL, "min-w-[5rem]")}
              value={variant.swatchLabel ?? ""}
              onChange={(event) =>
                onPatch(row.productId, { variantSwatchLabel: sanitizeVariationLabel(event.target.value) }, row.variantId)
              }
            />,
            "min-w-[6rem]"
          )
        ) : (
          <Dash />
        )}
      </td>
      <td className={TD}>
        {isParent ? (
          shell(
            "defaultSwatchLabel",
            <Input
              className={cn(CONTROL, "min-w-[5rem]")}
              value={product.defaultSwatchLabel ?? ""}
              onChange={(event) => onPatch(row.productId, {
                  defaultSwatchLabel: sanitizeVariationLabel(event.target.value),
                })}
            />,
            "min-w-[7rem]"
          )
        ) : (
          <Dash />
        )}
      </td>
      <td className={TD}>
        {shell(
          isParent ? "logistics" : "variantLogistics",
          <p
            className="max-w-[16rem] truncate text-xs text-muted-foreground"
            title={t("logisticsReadOnly")}
          >
            {logisticsSummary(isParent ? product.logistics : variant?.logistics) || "—"}
          </p>,
          "min-w-[12rem]"
        )}
      </td>
    </>
  );
}
