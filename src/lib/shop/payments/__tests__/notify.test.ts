import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const h = vi.hoisted(() => ({
  selects: [] as Array<{ table: string; columns: string }>,
  order: { reference: "R-1", contact_email: "a@b.c", created_by: "user-1" } as Record<string, unknown> | null,
  orderError: null as { message: string } | null,
  enqueue: vi.fn(async () => undefined),
}));

vi.mock("@/lib/email/enqueue.server", () => ({ enqueueEmail: h.enqueue }));
vi.mock("@/lib/supabase/admin", () => ({
  createServiceClient: () => ({
    from: (table: string) => {
      const c: Record<string, unknown> = {};
      c.select = (columns: string) => { h.selects.push({ table, columns }); return c; };
      c.eq = () => c;
      c.maybeSingle = async () =>
        table === "customer_orders" ? { data: h.order, error: h.orderError } : { data: { locale: "pt-BR" }, error: null };
      return c;
    },
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  h.selects = [];
  h.order = { reference: "R-1", contact_email: "a@b.c", created_by: "user-1" };
  h.orderError = null;
});

describe("paymentEmailTemplate", () => {
  it("is silent on rejection and on unknown states, mails on expiry/cancel", async () => {
    const { paymentEmailTemplate } = await import("../notify.server");
    expect(paymentEmailTemplate("rejected")).toBeNull();
    expect(paymentEmailTemplate("redirected")).toBeNull();
    expect(paymentEmailTemplate("expired")).toBe("paymentFailed");
    expect(paymentEmailTemplate("cancelled")).toBe("paymentFailed");
    expect(paymentEmailTemplate("pending")).toBe("paymentPending");
    expect(paymentEmailTemplate("approved")).toBe("paymentReceived");
  });
});

describe("notifyPaymentStatus", () => {
  it("selects only existing customer_orders columns (created_by, not user_id) and enqueues", async () => {
    const { notifyPaymentStatus } = await import("../notify.server");
    await notifyPaymentStatus({ attemptId: "att-1", orderId: "o1", status: "approved" });
    const orderSelect = h.selects.find((s) => s.table === "customer_orders")!;
    expect(orderSelect.columns.split(/,\s*/)).toEqual(["reference", "contact_email", "created_by"]);
    expect(h.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ to: "a@b.c", template: "paymentReceived", locale: "pt-BR", toUserId: "user-1", dedupeKey: "paymentReceived:att-1" })
    );
  });

  it("logs a lookup failure without PII and never throws", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.orderError = { message: "column does not exist" };
    const { notifyPaymentStatus } = await import("../notify.server");
    await expect(notifyPaymentStatus({ attemptId: "att-1", orderId: "o1", status: "expired" })).resolves.toBeUndefined();
    expect(h.enqueue).not.toHaveBeenCalled();
    expect(err).toHaveBeenCalled();
    expect(JSON.stringify(err.mock.calls)).not.toContain("a@b.c");
    err.mockRestore();
  });
});
