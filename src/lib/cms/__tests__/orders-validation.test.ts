import { describe, expect, it } from "vitest";
import {
  PDF_MAX_BYTES, parseAssigneePatch, parseOrderListQuery, parsePublishPayload, parseTransition, pickOrderFilters, validatePdf,
} from "@/lib/cms/orders/validation";

const items = [
  { sku: "A-1", name: "Acer", quantity: 10, unit: "un" },
  { sku: "B-2", name: "Birch", quantity: 3, unit: null },
];
const order = { items, currency: "EUR" };
const NOW = new Date("2026-12-09T12:00:00Z");

describe("parseOrderListQuery", () => {
  it("clamps and drops unknown values", () => {
    const q = parseOrderListQuery({ status: "nope", assignee: "x", country: "br", page: "-4", limit: "7", sort: "zzz", from: "2026-13-40" });
    expect(q).toMatchObject({ status: "", assignee: "", country: "BR", page: 1, limit: 50, sort: "created", from: "" });
  });
  it("accepts lifecycle statuses, aliases and staff ids", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(parseOrderListQuery({ status: "quoted", assignee: id }).assignee).toBe(id);
    expect(parseOrderListQuery({ status: "action", assignee: "me" })).toMatchObject({ status: "action", assignee: "me" });
    expect(pickOrderFilters({ q: "x", status: "open", page: 3 })).toEqual({ q: "x", status: "open" });
  });
});

describe("parseTransition / parseAssigneePatch", () => {
  it("only allows staff actions", () => {
    expect(parseTransition({ action: "ship" })).toEqual({ ok: true, value: "ship" });
    expect(parseTransition({ action: "accept" }).ok).toBe(false);
    expect(parseTransition(null).ok).toBe(false);
  });
  it("assignee can be cleared", () => {
    expect(parseAssigneePatch({ assigneeId: null })).toEqual({ ok: true, value: { assigneeId: null } });
    expect(parseAssigneePatch({}).ok).toBe(false);
  });
});

describe("parsePublishPayload", () => {
  const base = { lines: [{ sku: "A-1", unitPrice: 2.5 }, { sku: "B-2", unitPrice: "4" }], validityDays: 15 };
  it("prices each item and recomputes the total", () => {
    const r = parsePublishPayload(base, order, NOW);
    expect(r.ok && r.value.total).toBe(37);
    expect(r.ok && r.value.lines[0]).toMatchObject({ sku: "A-1", total: 25 });
    expect(r.ok && r.value.currency).toBe("EUR");
  });
  it("total is null when a line is on request", () => {
    const r = parsePublishPayload({ ...base, lines: [{ unitPrice: 2 }, { unitPrice: null }] }, order, NOW);
    expect(r.ok && r.value.total).toBeNull();
  });
  it("rejects extra/missing lines, foreign skus, bad prices and currency", () => {
    expect(parsePublishPayload({ lines: [{ unitPrice: 1 }] }, order, NOW).ok).toBe(false);
    expect(parsePublishPayload({ lines: [{ sku: "X", unitPrice: 1 }, { unitPrice: 1 }] }, order, NOW).ok).toBe(false);
    expect(parsePublishPayload({ lines: [{ unitPrice: -1 }, { unitPrice: 1 }] }, order, NOW).ok).toBe(false);
    expect(parsePublishPayload({ ...base, currency: "euro" }, order, NOW).ok).toBe(false);
  });
  it("validates expiry", () => {
    expect(parsePublishPayload({ ...base, validUntil: "2026-12-01T00:00:00Z" }, order, NOW).ok).toBe(false);
    expect(parsePublishPayload({ ...base, validityDays: 500 }, order, NOW).ok).toBe(false);
    const r = parsePublishPayload({ ...base, validityDays: undefined, validUntil: "2026-12-30T23:59:59Z" }, order, NOW);
    expect(r.ok && r.value.validUntil).toBe("2026-12-30T23:59:59.000Z");
  });
});

describe("validatePdf (S23)", () => {
  const pdf = new TextEncoder().encode("%PDF-1.7");
  it("accepts a real PDF", () => expect(validatePdf({ type: "application/pdf", size: 1000 }, pdf)).toBeNull());
  it("rejects wrong type, size and spoofed content", () => {
    expect(validatePdf({ type: "image/png", size: 10 }, pdf)).not.toBeNull();
    expect(validatePdf({ type: "application/pdf", size: PDF_MAX_BYTES + 1 }, pdf)).not.toBeNull();
    expect(validatePdf({ type: "application/pdf", size: 0 }, pdf)).not.toBeNull();
    expect(validatePdf({ type: "application/pdf", size: 10 }, new TextEncoder().encode("<html>"))).not.toBeNull();
  });
});
