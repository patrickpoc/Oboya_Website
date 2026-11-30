import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  buildLeadPayload,
  classifyCrmResponse,
  MAX_BODY_BYTES,
  serializeLeadPayload,
  signLeadBody,
  validateCrmUrl,
} from "../contract.mjs";

const meta = { ipHash: "h", page: "/p", locale: "pt-BR", referrer: "r", utm: { utm_source: "x" } };
const consent = { privacyNoticeVersion: "v1", acceptedAt: "2026-11-30T10:00:00.000Z" };

const contact = (over: Record<string, unknown> = {}) => ({
  id: "id-1",
  type: "contact",
  createdAt: "2026-11-30T10:00:00.123456+00:00",
  data: {
    firstName: "Ana", lastName: "Silva", email: "ana@example.com", phone: "",
    countryCode: "OTHER", countryName: "OTHER", subject: "Hi", message: "Hello",
    marketingOptIn: false, ...consent, meta, ...over,
  },
});

const item = (over: Record<string, unknown> = {}) => ({
  productId: "p1", variantId: null, variantName: null, variantColor: "red", image: "i.png",
  sku: "S1", name: "Prod", quantity: 2, saleMode: "quote", unitPrice: null, lineTotal: null, ...over,
});
const quote = (over: Record<string, unknown> = {}) => ({
  id: "id-2",
  type: "quote",
  createdAt: "2026-11-30T10:00:00Z",
  data: {
    company: "Acme", contactName: "Ana", email: "a@b.co", phone: "1", country: "Brazil",
    countryCode: "BR", message: "", currency: "USD", officeId: null, items: [item()],
    itemCount: 1, total: null, pricing: "quote_only", pendingItemCount: 1, marketingOptIn: true,
    ...consent, meta, referenceId: "RFQ-1", ...over,
  },
});

describe("buildLeadPayload", () => {
  it("maps contact, omits empty phone/company and meta", () => {
    const r = buildLeadPayload(contact());
    expect(r).toEqual({
      ok: true,
      payload: {
        type: "contact", firstName: "Ana", lastName: "Silva", email: "ana@example.com",
        countryCode: "OTHER", countryName: "OTHER", subject: "Hi", message: "Hello",
        privacyAccepted: true, marketingOptIn: false, locale: "pt-BR",
        submittedAt: "2026-11-30T10:00:00.123+00:00",
      },
    });
    const json = serializeLeadPayload((r as { payload: object }).payload);
    for (const k of ["meta", "ipHash", "referrer", "utm", "privacyNoticeVersion", "acceptedAt"]) {
      expect(json).not.toContain(k);
    }
  });

  it("maps quote with nulls, no image/variantColor/unit", () => {
    const r = buildLeadPayload(quote());
    expect(r.ok).toBe(true);
    const p = (r as { payload: { items: unknown } }).payload;
    expect(p).toMatchObject({
      referenceId: "RFQ-1", officeId: null, total: null, message: "", locale: "pt-BR",
      marketingOptIn: true, submittedAt: "2026-11-30T10:00:00.000+00:00",
    });
    expect(p.items).toEqual([
      { productId: "p1", sku: "S1", name: "Prod", quantity: 2, saleMode: "quote", unitPrice: null, lineTotal: null },
    ]);
    const json = serializeLeadPayload(p);
    expect(json).not.toMatch(/image|variantColor|"unit"|itemCount|pendingItemCount/);
  });

  it("skips redacted and other types", () => {
    expect(buildLeadPayload({ ...contact(), data: { redacted: true } })).toMatchObject({ status: "skipped" });
    expect(buildLeadPayload({ ...contact(), type: "newsletter" })).toMatchObject({ status: "skipped" });
  });

  it("fails without privacy evidence", () => {
    expect(buildLeadPayload(contact({ acceptedAt: undefined }))).toEqual({
      ok: false, status: "failed", reason: "privacy_not_recorded",
    });
  });

  it("fails on bad items and oversize", () => {
    expect(buildLeadPayload(quote({ items: [] })).ok).toBe(false);
    expect(buildLeadPayload(quote({ items: Array(51).fill(item()) })).ok).toBe(false);
    expect(buildLeadPayload(quote({ items: [item({ sku: "" })] })).ok).toBe(false);
    expect(buildLeadPayload(contact({ message: "x".repeat(MAX_BODY_BYTES) }))).toMatchObject({
      status: "failed", reason: "payload_too_large",
    });
  });

  it("is deterministic", () => {
    const a = serializeLeadPayload((buildLeadPayload(quote()) as { payload: object }).payload);
    const b = serializeLeadPayload((buildLeadPayload(quote()) as { payload: object }).payload);
    expect(a).toBe(b);
  });
});

describe("signLeadBody / classify", () => {
  it("signs t.body with HMAC-SHA256", () => {
    const body = '{"a":1}';
    const hex = createHmac("sha256", "s").update("1700000000." + body).digest("hex");
    const sig = signLeadBody("s", body, 1700000000);
    expect(sig).toBe(`t=1700000000,v1=${hex}`);
    expect(sig).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
  });

  it("classifies responses", () => {
    expect(classifyCrmResponse(201)).toBe("sent");
    expect(classifyCrmResponse(200)).toBe("sent");
    for (const s of [429, 500, 503, "network", "timeout"] as const) expect(classifyCrmResponse(s)).toBe("retry");
    for (const s of [400, 401, 413, 302]) expect(classifyCrmResponse(s)).toBe("failed");
  });
});

describe("coercion and url", () => {
  it("coerces types and locale prefixes", () => {
    const r = buildLeadPayload(
      quote({
        message: "  hi  ", officeId: 7, total: "5", meta: { locale: "zh-Hans" },
        items: [item({ variantId: 3, unitPrice: "2", lineTotal: 4, name: undefined })],
      })
    ) as { payload: { message: string; officeId: string; total: null; locale: string; items: object[] } };
    expect(r.payload).toMatchObject({ message: "hi", officeId: "7", total: null, locale: "zh-CN" });
    expect(r.payload.items[0]).toEqual({ variantId: "3", sku: "S1", quantity: 2, saleMode: "quote", productId: "p1", unitPrice: null, lineTotal: 4 });
  });
  it("validates CRM url", () => {
    expect(validateCrmUrl("https://a.co/x", true)).not.toBeNull();
    expect(validateCrmUrl("http://localhost:3000/x", false)).not.toBeNull();
    expect(validateCrmUrl("http://localhost:3000/x", true)).toBeNull();
    expect(validateCrmUrl("http://evil.com", false)).toBeNull();
    expect(validateCrmUrl("", false)).toBeNull();
  });
});
