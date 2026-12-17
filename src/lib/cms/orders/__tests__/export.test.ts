import { describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createServiceClient: () => ({}) }));

import type { OrderSnapshotInput } from "@/lib/crm/order-events.server";
import { LINE_COLUMNS, ORDER_COLUMNS, buildExportOrder, exportFilename, parseExportFormat, pickAttempt, toCsv, toJson, toXlsx } from "../export";

const snapshot = (ref: string, lines = 2): OrderSnapshotInput => ({
  order: { id: `id-${ref}`, reference: ref, kind: "purchase", status: "paid", payment_status: "paid", currency: "BRL", country_code: "BR", created_at: "2026-12-17T09:00:00Z", total_amount: 300, refunded_amount: 0, contact_name: "Ana" },
  items: [
    { sku: "A-1", name: "Cup", quantity: 2, unit: "pc", unit_price: 100, currency: "BRL", meta: { productId: "P1", variantId: "v1" } },
    { sku: "=B-1", name: "Lid", quantity: 1, unit_price: 100, meta: {} },
  ].slice(0, lines),
  company: { id: "c1", crm_account_id: "acc", legal_name: "Acme, Ltda", trade_name: null, tax_id: "12.345.678/0001-90", tax_id_type: "cnpj", country_code: "BR" },
  attempt: {
    gateway: "mercadopago", environment: "live", provider_payment_id: "99", provider_preference_id: "pref-1", payment_method_id: "visa", installments: 3,
    approved_at: "2026-12-17T10:00:00Z", fee_amount: 12, net_amount: 288, mixed_cart: true,
    allocation: { entities: [{ accountSlug: "mp-br-ecovaso", legalEntityName: "Ecovaso", amount: 200, percent: 66.67, skus: ["A-1"] }] },
  },
  account: { slug: "mp-br-recycling", legal_entity_name: "Oboya Recycling" },
});

describe("order export shaping", () => {
  const order = buildExportOrder(snapshot("PO-1"), false);

  it("reuses the CRM v2 serializer and adds export fields; no contact without PII", () => {
    expect(order.totals).toMatchObject({ total: 300, fee: 12, net: 288 });
    expect(order.gateway).toMatchObject({ accountSlug: "mp-br-recycling", legalEntity: "Oboya Recycling", paymentId: "99" });
    expect(order.company).toMatchObject({ legalName: "Acme, Ltda" });
    expect(order.company?.taxId).not.toContain("12.345");
    expect(order.company?.taxId?.endsWith("1-90")).toBe(true);
    expect(buildExportOrder(snapshot("PO-1"), true).company?.taxId).toBe("12.345.678/0001-90");
    expect(order.lines[0]).toMatchObject({ sku: "A-1", variantId: "v1", quantity: 2, unitPrice: 100, lineTotal: 200 });
    expect(order.allocations[0]).toMatchObject({ accountSlug: "mp-br-ecovaso", amount: 200, percent: 66.67 });
    expect(order.providerPreferenceId).toBe("pref-1");
    expect(order.contact).toBeNull();
    expect(buildExportOrder(snapshot("PO-1"), true).contact?.name).toBe("Ana");
  });

  it("CSV: stable header, one row per line, quoted commas, formula guard", () => {
    const csv = toCsv([order, buildExportOrder(snapshot("PO-2", 1), false)]).replace(/^﻿/, "").trim().split("\r\n");
    expect(csv[0]).toBe([...ORDER_COLUMNS, ...LINE_COLUMNS].join(","));
    expect(csv).toHaveLength(1 + 2 + 1);
    expect(csv[1]).toContain('"Acme, Ltda"');
    expect(csv[2]).toContain("'=B-1");
    expect(csv[1]).toContain("mp-br-ecovaso:200:66.67%");
  });

  it("JSON: versioned wrapper with the orders", () => {
    const parsed = JSON.parse(toJson([order], new Date("2026-12-18T00:00:00Z")));
    expect(parsed).toMatchObject({ version: 2, exportedAt: "2026-12-18T00:00:00.000Z" });
    expect(parsed.orders[0].reference).toBe("PO-1");
  });

  it("XLSX: Orders, Lines and Allocations sheets for a batch", () => {
    const book = XLSX.read(toXlsx([order, buildExportOrder(snapshot("PO-2"), false)]), { type: "buffer" });
    expect(book.SheetNames).toEqual(["Orders", "Lines", "Allocations"]);
    expect(XLSX.utils.sheet_to_json(book.Sheets.Orders)).toHaveLength(2);
    expect(XLSX.utils.sheet_to_json(book.Sheets.Lines)).toHaveLength(4);
    expect(XLSX.utils.sheet_to_json(book.Sheets.Allocations)).toHaveLength(2);
  });

  it("picks the pointed attempt, else the highest number; filename and format are safe", () => {
    const a = [{ id: "a1", attempt_no: 1 }, { id: "a2", attempt_no: 2 }];
    expect(pickAttempt({ payment_attempt_id: "a1" }, a)?.id).toBe("a1");
    expect(pickAttempt({}, a)?.id).toBe("a2");
    expect(pickAttempt({}, [])).toBeNull();
    expect(parseExportFormat("xlsx")).toBe("xlsx");
    expect(parseExportFormat("pdf")).toBeNull();
    expect(exportFilename("csv", "PO/../1", new Date("2026-12-17T00:00:00Z"))).toBe("oboya-orders-po-1-2026-12-17.csv");
  });
});
