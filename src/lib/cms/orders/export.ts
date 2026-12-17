import * as XLSX from "xlsx";
import { maskTaxId } from "@/lib/account/countries/registry";
import { csvCell } from "@/lib/cms/customers/csv";
import { buildOrderEventBody, type OrderSnapshotInput } from "@/lib/crm/order-events.server";

export type ExportFormat = "csv" | "xlsx" | "json";
export const EXPORT_FORMATS: readonly ExportFormat[] = ["csv", "xlsx", "json"];
export const EXPORT_MAX_ORDERS = 1000;

type Json = Record<string, unknown>;

export type ExportLine = {
  sku: string | null; productId: string | null; variantId: string | null; name: string | null; quantity: number | null;
  unit: string | null; unitPrice: number | null; currency: string | null; lineTotal: number | null;
};
export type ExportAllocation = { accountSlug: string | null; legalEntity: string | null; amount: number | null; percent: number | null; skus: string[] };
/** The CRM v2 `order` object (same serializer as the outbox) plus two export-only fields. */
export type ExportOrder = {
  id: string; reference: string; kind: string | null; status: string; paymentStatus: string | null; currency: string | null;
  countryCode: string | null;
  totals: { subtotal: number | null; total: number | null; fee: number | null; net: number | null; refunded: number | null };
  gateway: { name: string | null; accountSlug: string | null; legalEntity: string | null; environment: string | null; paymentId: string | null; paymentMethod: string | null; installments: number | null; paidAt: string | null } | null;
  allocations: ExportAllocation[];
  mixedCart: boolean;
  company: { id: unknown; crmAccountId: string | null; legalName: string | null; tradeName: string | null; taxId: string | null; taxIdType: string | null; countryCode: string | null } | null;
  contact: { name: string | null; email: string | null; phone: string | null } | null;
  lines: ExportLine[];
  shippingAddress: unknown;
  billingAddress: unknown;
  createdAt: string | null;
  providerPreferenceId: string | null;
};

const str = (v: unknown) => (typeof v === "string" && v ? v : null);

/** Picks the attempt that represents the order: the pointer on the order, else the highest attempt number. */
export function pickAttempt(order: Json, attempts: Json[]): Json | null {
  if (attempts.length === 0) return null;
  const pointed = attempts.find((a) => a.id === order.payment_attempt_id);
  if (pointed) return pointed;
  return [...attempts].sort((a, b) => Number(b.attempt_no ?? 0) - Number(a.attempt_no ?? 0))[0];
}

/** `sensitive` = contact, addresses and the full company tax id; otherwise the tax id is masked and the rest is null. */
export function buildExportOrder(input: OrderSnapshotInput, sensitive: boolean, now = new Date()): ExportOrder {
  const body = JSON.parse(
    buildOrderEventBody(input, { event: "order.paid", eventId: "export", occurredAt: now.toISOString() }, sensitive)
  ) as { order: Omit<ExportOrder, "createdAt" | "providerPreferenceId"> };
  const order = body.order;
  if (!sensitive && order.company?.taxId) order.company = { ...order.company, taxId: maskTaxId(order.company.taxId) };
  return {
    ...order,
    createdAt: str(input.order.created_at),
    providerPreferenceId: str(input.attempt?.provider_preference_id) ?? str(input.attempt?.provider_session_id),
  };
}

export const ORDER_COLUMNS = [
  "reference", "kind", "status", "payment_status", "created_at", "paid_at", "currency", "subtotal", "total", "fee", "net", "refunded",
  "gateway", "environment", "receiving_account", "legal_entity", "payment_id", "preference_id", "payment_method", "installments",
  "mixed_cart", "company_legal_name", "company_tax_id", "company_tax_id_type", "company_country", "crm_account_id", "allocations",
] as const;
export const LINE_COLUMNS = [
  "line_sku", "line_product_id", "line_variant_id", "line_name", "line_quantity", "line_unit", "line_unit_price", "line_currency", "line_total",
] as const;
export const ALLOCATION_COLUMNS = ["reference", "account", "legal_entity", "amount", "percent", "skus"] as const;

type Cell = string | number | boolean | null;

export function allocationSummary(allocations: ExportAllocation[]): string {
  return allocations.map((a) => `${a.accountSlug ?? ""}:${a.amount ?? ""}:${a.percent ?? ""}%`).join("|");
}

export function orderCells(o: ExportOrder): Cell[] {
  return [
    o.reference, o.kind, o.status, o.paymentStatus, o.createdAt, o.gateway?.paidAt ?? null, o.currency,
    o.totals.subtotal, o.totals.total, o.totals.fee, o.totals.net, o.totals.refunded,
    o.gateway?.name ?? null, o.gateway?.environment ?? null, o.gateway?.accountSlug ?? null, o.gateway?.legalEntity ?? null,
    o.gateway?.paymentId ?? null, o.providerPreferenceId, o.gateway?.paymentMethod ?? null, o.gateway?.installments ?? null,
    o.mixedCart ? "yes" : "no", o.company?.legalName ?? null, o.company?.taxId ?? null, o.company?.taxIdType ?? null,
    o.company?.countryCode ?? null, o.company?.crmAccountId ?? null, allocationSummary(o.allocations),
  ];
}

export const lineCells = (l: ExportLine): Cell[] => [
  l.sku, l.productId, l.variantId, l.name, l.quantity, l.unit, l.unitPrice, l.currency, l.lineTotal,
];
const EMPTY_LINE: Cell[] = LINE_COLUMNS.map(() => null);

/** One row per order line with the order columns repeated (ERP importers expect flat rows). */
export function toCsv(orders: ExportOrder[]): string {
  const rows = [[...ORDER_COLUMNS, ...LINE_COLUMNS].join(",")];
  for (const o of orders) {
    const head = orderCells(o);
    const lines = o.lines.length > 0 ? o.lines.map(lineCells) : [EMPTY_LINE];
    for (const l of lines) rows.push([...head, ...l].map(csvCell).join(","));
  }
  return `﻿${rows.join("\r\n")}\r\n`;
}

export function toJson(orders: ExportOrder[], now = new Date()): string {
  return JSON.stringify({ version: 2, exportedAt: now.toISOString(), orders }, null, 2);
}

/** Text cells are guarded against formula injection like the CSV. */
const safe = (v: Cell): Cell => (typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

export function toXlsx(orders: ExportOrder[]): Uint8Array {
  const book = XLSX.utils.book_new();
  const sheet = (header: readonly string[], rows: Cell[][]) => XLSX.utils.aoa_to_sheet([[...header], ...rows.map((r) => r.map(safe))]);
  XLSX.utils.book_append_sheet(book, sheet(ORDER_COLUMNS, orders.map(orderCells)), "Orders");
  XLSX.utils.book_append_sheet(
    book,
    sheet(["reference", ...LINE_COLUMNS], orders.flatMap((o) => o.lines.map((l) => [o.reference, ...lineCells(l)]))),
    "Lines"
  );
  XLSX.utils.book_append_sheet(
    book,
    sheet(ALLOCATION_COLUMNS, orders.flatMap((o) => o.allocations.map((a) => [o.reference, a.accountSlug, a.legalEntity, a.amount, a.percent, a.skus.join(" ")]))),
    "Allocations"
  );
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Uint8Array;
}

export const EXPORT_MIME: Record<ExportFormat, string> = {
  csv: "text/csv; charset=utf-8",
  json: "application/json; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/** `oboya-orders-<reference|batch>-YYYY-MM-DD.<ext>` (ASCII only). */
export function exportFilename(format: ExportFormat, reference?: string, now = new Date()): string {
  const slug = (reference ?? "batch").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "batch";
  return `oboya-orders-${slug}-${now.toISOString().slice(0, 10)}.${format}`;
}

export function parseExportFormat(value: string | null): ExportFormat | null {
  return EXPORT_FORMATS.find((f) => f === value) ?? null;
}
