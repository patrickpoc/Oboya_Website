import { describe, expect, it } from "vitest";
import {
  parseAddressInput,
  parseCompanyPatch,
  parseMemberPatch,
  parseMessageBody,
  parseNoteBody,
  parseStatusAction,
} from "@/lib/cms/customers/validation";
import { csvCell, customersToCsv, maskEmail } from "@/lib/cms/customers/csv";
import type { AdminCustomerRow } from "@/lib/cms/customers/types";

const BR_COMPANY = { countryCode: "BR", accountType: "company" as const };

describe("parseCompanyPatch", () => {
  it("validates the primary document against the country registry (S18)", () => {
    expect(parseCompanyPatch({ taxId: "11.222.333/0001-81", documentId: "cnpj" }, BR_COMPANY)).toEqual({
      ok: true,
      value: { taxId: "11222333000181", documentId: "cnpj" },
    });
    expect(parseCompanyPatch({ taxId: "11.222.333/0001-00", documentId: "cnpj" }, BR_COMPANY)).toMatchObject({ ok: false });
    expect(parseCompanyPatch({ taxId: "123", documentId: "cpf" }, BR_COMPANY)).toMatchObject({ ok: false, error: /Unknown document/ });
    expect(parseCompanyPatch({ taxId: "123" }, BR_COMPANY)).toMatchObject({ ok: false });
  });
  it("validates registration extras and scalar fields", () => {
    expect(parseCompanyPatch({ registration: { ie: "123.456.789" } }, BR_COMPANY)).toEqual({ ok: true, value: { registration: { ie: "123456789" } } });
    expect(parseCompanyPatch({ registration: { ssn: "1" } }, BR_COMPANY)).toMatchObject({ ok: false });
    expect(parseCompanyPatch({ legalName: "  " }, BR_COMPANY)).toMatchObject({ ok: false });
    expect(parseCompanyPatch({ website: "javascript:alert(1)" }, BR_COMPANY)).toMatchObject({ ok: false });
    expect(parseCompanyPatch({ phoneE164: "11 99999" }, BR_COMPANY)).toMatchObject({ ok: false });
    expect(parseCompanyPatch({ defaultCurrency: "br" }, BR_COMPANY)).toMatchObject({ ok: false });
    expect(parseCompanyPatch({ legalName: "ACME", tradeName: "", crmAccountId: "crm-1" }, BR_COMPANY)).toEqual({
      ok: true,
      value: { legalName: "ACME", tradeName: null, crmAccountId: "crm-1" },
    });
  });
  it("rejects empty, non-object and unknown-only bodies", () => {
    expect(parseCompanyPatch(null, BR_COMPANY)).toMatchObject({ ok: false });
    expect(parseCompanyPatch({ status: "blocked" }, BR_COMPANY)).toMatchObject({ ok: false, error: "Nothing to update" });
  });
});

describe("small body parsers", () => {
  it("status, note, message and member", () => {
    expect(parseStatusAction({ action: "block" })).toEqual({ ok: true, value: "block" });
    expect(parseStatusAction({ action: "delete" })).toMatchObject({ ok: false });
    expect(parseNoteBody({ body: "  hi " })).toEqual({ ok: true, value: "hi" });
    expect(parseNoteBody({ body: "" })).toMatchObject({ ok: false });
    expect(parseNoteBody({ body: "x".repeat(5001) })).toMatchObject({ ok: false });
    const orderId = "11111111-1111-4111-8111-111111111111";
    expect(parseMessageBody({ orderId, body: "hello" })).toEqual({ ok: true, value: { orderId, body: "hello" } });
    expect(parseMessageBody({ orderId: "1", body: "hello" })).toMatchObject({ ok: false });
    expect(parseMemberPatch({ userId: orderId, role: "buyer" })).toEqual({ ok: true, value: { userId: orderId, role: "buyer" } });
    expect(parseMemberPatch({ userId: orderId, remove: true })).toEqual({ ok: true, value: { userId: orderId, remove: true } });
    expect(parseMemberPatch({ userId: orderId, role: "god" })).toMatchObject({ ok: false });
  });
});

describe("parseAddressInput", () => {
  it("enforces the country's address rule", () => {
    const ok = parseAddressInput(
      { kind: "billing", line1: "Rua A, 1", district: "Centro", city: "São Paulo", stateCode: "SP", postalCode: "01000-000", isDefaultBilling: true, isDefaultShipping: true },
      "BR"
    );
    expect(ok).toMatchObject({ ok: true, value: { countryCode: "BR", kind: "billing", isDefaultBilling: true, isDefaultShipping: false } });
    expect(parseAddressInput({ line1: "Rua A", city: "SP", stateCode: "XX", postalCode: "123" }, "BR")).toMatchObject({
      ok: false,
      error: expect.stringContaining("stateCode"),
    });
    expect(parseAddressInput({ line1: "1 Main St", city: "Austin", stateCode: "TX", postalCode: "73301", phoneE164: "123" }, "US")).toMatchObject({ ok: false, error: /E\.164/ });
    expect(parseAddressInput("nope", "US")).toMatchObject({ ok: false });
  });
});

describe("csv", () => {
  const row: AdminCustomerRow = {
    id: "id-1", accountType: "company", legalName: "=HYPERLINK(\"x\")", tradeName: 'Say "hi", world', countryCode: "BR",
    taxIdMasked: "••••••••0190", taxIdType: "cnpj", taxIdLabel: "cnpj", status: "active", complete: true, memberCount: 2,
    openOrderCount: 1, orderCount: 3, lastActivityAt: "2026-01-01T00:00:00.000Z", createdAt: "2025-12-01T00:00:00.000Z", crmAccountId: null,
  };
  it("neutralises formulas and quotes separators", () => {
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    const csv = customersToCsv([row]);
    expect(csv.startsWith("﻿id,legal_name")).toBe(true);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain('"Say ""hi"", world"');
    expect(csv).toContain("••••••••0190");
    expect(csv).not.toMatch(/@/);
  });
  it("masks e-mails", () => {
    expect(maskEmail("maria.silva@example.com")).toBe("m***@e***.com");
    expect(maskEmail("bad")).toBe("***");
    expect(maskEmail(null)).toBe("");
  });
});
