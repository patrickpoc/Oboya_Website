import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createServiceClient: () => ({}) }));

import { buildOrderEventBody, signOrderEvent, type OrderSnapshotInput } from "../order-events.server";
import { signLeadBody } from "../contract.mjs";

const input: OrderSnapshotInput = {
  order: {
    id: "o1", reference: "PO-1", kind: "purchase", status: "paid", payment_status: "paid", currency: "BRL", country_code: "BR",
    total_amount: 300, fee_amount: 12, net_amount: 288, refunded_amount: 0,
    contact_name: "Ana", contact_email: "ana@x.com", contact_phone: "1", shipping_address: { city: "SP" }, billing_address: { city: "RJ" },
  },
  items: [{ sku: "A-1", name: "Cup", quantity: 2, unit: "pc", unit_price: 100, currency: "BRL", meta: { productId: "A-1", variantId: "v1" } },
    { sku: "B-1", name: "Lid", quantity: 1, unit_price: 100, meta: {} }],
  company: { id: "c1", crm_account_id: "acc-1", legal_name: "Acme Ltda", trade_name: null, tax_id: "123", tax_id_type: "cnpj", country_code: "BR" },
  attempt: {
    gateway: "mercadopago", environment: "test", provider_payment_id: "99", payment_method_id: "visa", installments: 3,
    approved_at: "2026-12-17T10:00:00Z", fee_amount: 12, net_amount: 288, mixed_cart: true,
    allocation: { entities: [{ accountSlug: "mp-br-ecovaso", legalEntityName: "Ecovaso", amount: 200, percent: 66.67, skus: ["A-1"] }] },
  },
  account: { slug: "mp-br-recycling", legal_entity_name: "Oboya Recycling" },
};
const meta = { event: "order.paid" as const, eventId: "evt-1", occurredAt: "2026-12-17T10:00:00Z" };

describe("order event payload v2", () => {
  it("omits contact and addresses by default", () => {
    const body = JSON.parse(buildOrderEventBody(input, meta, false));
    expect(body.version).toBe(2);
    expect(body.order.contact).toBeNull();
    expect(body.order.shippingAddress).toBeNull();
    expect(body.order.billingAddress).toBeNull();
    expect(JSON.stringify(body)).not.toContain("ana@x.com");
  });

  it("includes contact and addresses when PII is on", () => {
    const body = JSON.parse(buildOrderEventBody(input, meta, true));
    expect(body.order.contact).toEqual({ name: "Ana", email: "ana@x.com", phone: "1" });
    expect(body.order.shippingAddress).toEqual({ city: "SP" });
  });

  it("carries gateway, allocations, company, lines and totals", () => {
    const o = JSON.parse(buildOrderEventBody(input, meta, false)).order;
    expect(o.gateway).toMatchObject({ accountSlug: "mp-br-recycling", legalEntity: "Oboya Recycling", paymentId: "99", installments: 3 });
    expect(o.allocations).toEqual([{ accountSlug: "mp-br-ecovaso", legalEntity: "Ecovaso", amount: 200, percent: 66.67, skus: ["A-1"] }]);
    expect(o.company).toMatchObject({ crmAccountId: "acc-1", legalName: "Acme Ltda", taxId: "123" });
    expect(o.lines[0]).toMatchObject({ sku: "A-1", quantity: 2, unitPrice: 100, lineTotal: 200, variantId: "v1" });
    expect(o.totals).toEqual({ subtotal: 300, total: 300, fee: 12, net: 288, refunded: 0 });
  });

  it("is byte-identical across retries", () => {
    expect(buildOrderEventBody(input, meta, true)).toBe(buildOrderEventBody(input, meta, true));
  });

  it("signs with the HMAC contract and sets the idempotency key", () => {
    const body = buildOrderEventBody(input, meta, false);
    const secret = "s".repeat(40);
    const headers = signOrderEvent(secret, body, "crm:o1:order.paid", 1_800_000_000_000);
    expect(headers["X-Oboya-Signature"]).toBe(signLeadBody(secret, body, 1_800_000_000));
    expect(headers["Idempotency-Key"]).toBe("crm:o1:order.paid");
  });
});
