import type { AdminCustomerRow } from "./types";

const HEADERS = [
  "id", "legal_name", "trade_name", "country", "account_type", "tax_id_type", "tax_id_masked",
  "status", "complete", "members", "open_orders", "orders", "last_activity", "created_at", "crm_account_id",
];

/** Prevents spreadsheet formula injection and quotes fields with separators/quotes/newlines. */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV with masked tax ids only; e-mails and phones are never exported (S17). */
export function customersToCsv(rows: AdminCustomerRow[]): string {
  const lines = [HEADERS.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.id, r.legalName, r.tradeName, r.countryCode, r.accountType, r.taxIdType, r.taxIdMasked,
        r.status, r.complete ? "yes" : "no", r.memberCount, r.openOrderCount, r.orderCount,
        r.lastActivityAt, r.createdAt, r.crmAccountId,
      ]
        .map(csvCell)
        .join(",")
    );
  }
  return `﻿${lines.join("\r\n")}\r\n`;
}

/** `j***@d***.com` — enough to recognise, not enough to contact. */
export function maskEmail(email: string | null | undefined): string {
  if (!email) return "";
  const at = email.indexOf("@");
  if (at <= 0) return "***";
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const dot = domain.lastIndexOf(".");
  const host = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : "";
  return `${local[0]}***@${host[0] ?? ""}***${tld}`;
}
