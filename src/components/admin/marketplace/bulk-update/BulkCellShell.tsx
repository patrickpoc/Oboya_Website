"use client";

import type { ReactNode } from "react";
import { formatFieldDisplayValue } from "@/lib/cms/bulk-update/display-labels";
import { issuesForProduct } from "@/lib/cms/bulk-update/validate";
import type {
  BulkEditableField,
  BulkUpdateCatalog,
  BulkValidationIssue,
  BulkWorkspaceRow,
} from "@/lib/cms/bulk-update/types";
import { cn } from "@/lib/utils";

export function CellShell({
  field,
  row,
  catalog,
  locale,
  issues,
  children,
  className,
}: {
  field: BulkEditableField;
  row: BulkWorkspaceRow;
  catalog: BulkUpdateCatalog;
  locale: string;
  issues: BulkValidationIssue[];
  children: ReactNode;
  className?: string;
}) {
  const changed = row.changedFields.includes(field);
  // Variant rows only see their own issues; the parent row never sees a sibling's.
  const fieldIssues = issuesForProduct(
    issues,
    row.productId,
    field,
    row.kind === "variant" ? row.variantId : null
  );
  const blocked = fieldIssues.some((issue) => issue.status === "blocked");
  const warning = fieldIssues.some((issue) => issue.status === "warning");
  const original = formatFieldDisplayValue(
    field,
    row.original,
    catalog,
    locale,
    row.variantId
  );
  const pending = formatFieldDisplayValue(
    field,
    row.pending,
    catalog,
    locale,
    row.variantId
  );

  return (
    <div
      className={cn(
        "space-y-1 rounded-md p-1",
        blocked && "bg-red-50 ring-1 ring-red-200",
        !blocked && warning && "bg-amber-50 ring-1 ring-amber-200",
        !blocked && !warning && changed && "bg-emerald-50 ring-1 ring-emerald-200",
        className
      )}
    >
      {children}
      {changed && (
        <p className="break-words text-[10px] font-normal leading-tight text-emerald-700">
          <span className="text-muted-foreground">{original || "—"}</span>
          {" → "}
          <span className="font-medium">{pending || "—"}</span>
        </p>
      )}
      {blocked && (
        <p className="text-[10px] font-normal leading-tight text-red-700">
          {fieldIssues.find((i) => i.status === "blocked")?.message}
        </p>
      )}
      {!blocked && warning && (
        <p className="text-[10px] font-normal leading-tight text-amber-700">
          {fieldIssues.find((i) => i.status === "warning")?.message}
        </p>
      )}
    </div>
  );
}
