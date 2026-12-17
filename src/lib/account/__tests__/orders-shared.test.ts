import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ isServiceRoleConfigured: () => false, createServiceClient: () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
import { isOrderListFilter, isUuid, normalizeOrderSearch, statusesForFilter } from "@/lib/account/orders.shared";
import { projectHistoryDetail, projectHistoryEntry } from "@/lib/account/history.server";
import { availableActions, customerNeedsAction } from "@/lib/account/order-lifecycle";
import type { OrderStatus } from "@/lib/account/types";

describe("orders.shared", () => {
  it("normalizes search terms to reference/SKU characters and 40 chars", () => {
    expect(normalizeOrderSearch("  OBOYA-BR-128 ")).toBe("OBOYA-BR-128");
    expect(normalizeOrderSearch("x' or 1=1 --")).toBe("x or 11 --");
    expect(normalizeOrderSearch("%".repeat(10) + "a".repeat(50))).toHaveLength(40);
    expect(normalizeOrderSearch(undefined)).toBe("");
  });
  it("maps list filters to status sets", () => {
    expect(statusesForFilter("all")).toBeNull();
    expect(statusesForFilter("action")).toEqual(["quoted", "awaiting_payment"]);
    expect(statusesForFilter("open")).toContain("submitted");
    expect(statusesForFilter("closed")).toContain("expired");
    expect(isOrderListFilter("open")).toBe(true);
    expect(isOrderListFilter("drop")).toBe(false);
  });
  it("detects uuids", () => {
    expect(isUuid("11111111-1111-4111-8111-111111111111")).toBe(true);
    expect(isUuid("OBOYA-BR-128")).toBe(false);
  });
});

describe("history projection (S7)", () => {
  const row = (data: Record<string, unknown>, status = "new") => ({ id: "s1", status, created_at: "2026-01-01T00:00:00Z", data });
  it("hides submissions that already are customer orders and spam", () => {
    expect(projectHistoryEntry(row({ customerOrderId: "o1", referenceId: "R" }))).toBeNull();
    expect(projectHistoryEntry(row({ referenceId: "R" }, "spam"))).toBeNull();
  });
  it("exposes only public fields", () => {
    const d = projectHistoryDetail(row({
      referenceId: "OBOYA-BR-087", email: "a@b.co", phone: "+55", company: "ACME", meta: { ipHash: "x" },
      items: [{ sku: "S", name: "N", quantity: 2, unitPrice: 9, image: "/i.png" }], currency: "BRL", total: 18, message: "hi", officeId: "br",
    }, "converted"))!;
    expect(d).toEqual({
      id: "s1", reference: "OBOYA-BR-087", createdAt: "2026-01-01T00:00:00Z", status: "closedWon", itemCount: 1, currency: "BRL", total: 18,
      message: "hi", items: [{ productId: null, variantId: null, sku: "S", name: "N", quantity: 2, image: "/i.png" }],
    });
    expect(JSON.stringify(d)).not.toMatch(/a@b\.co|ipHash|ACME|\+55/);
  });
});

describe("customer UI actions follow the lifecycle matrix", () => {
  const expectActions = (s: OrderStatus, actions: string[]) => expect(availableActions("customer", s).sort()).toEqual(actions.sort());
  it("quoted → accept/decline/request_revision; early → cancel; final → nothing", () => {
    expectActions("quoted", ["accept", "decline", "request_revision"]);
    expectActions("submitted", ["cancel"]);
    expectActions("under_review", ["cancel"]);
    for (const s of ["revision_requested", "accepted", "declined", "expired", "cancelled", "closed", "in_production", "shipped", "delivered"] as OrderStatus[]) expectActions(s, []);
    expect(customerNeedsAction("quoted")).toBe(true);
    expect(customerNeedsAction("accepted")).toBe(false);
  });
});
