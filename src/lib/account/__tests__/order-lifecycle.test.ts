import { describe, expect, it } from "vitest";
import { availableActions, inboxStatusFor, nextOrderStatus, publicHistoryStatus } from "@/lib/account/order-lifecycle";

describe("order lifecycle", () => {
  it("applies the transition matrix per actor", () => {
    expect(nextOrderStatus("staff", "start_review", "submitted")).toBe("under_review");
    expect(nextOrderStatus("customer", "accept", "quoted")).toBe("accepted");
    expect(nextOrderStatus("customer", "accept", "submitted")).toBeNull();
    expect(nextOrderStatus("customer", "start_review", "submitted")).toBeNull();
    expect(nextOrderStatus("staff", "close", "delivered")).toBe("closed");
    expect(nextOrderStatus("staff", "ship", "accepted")).toBeNull();
  });
  it("lists available actions", () => {
    expect(availableActions("customer", "quoted").sort()).toEqual(["accept", "decline", "request_revision"]);
    expect(availableActions("customer", "closed")).toEqual([]);
  });
  it("maps to inbox statuses like the SQL function", () => {
    expect(inboxStatusFor("submitted")).toBe("new");
    expect(inboxStatusFor("revision_requested")).toBe("in_progress");
    expect(inboxStatusFor("quoted")).toBe("replied");
    expect(inboxStatusFor("delivered")).toBe("converted");
    expect(inboxStatusFor("expired")).toBe("archived");
    expect(publicHistoryStatus("converted")).toBe("closedWon");
    expect(publicHistoryStatus("spam")).toBeNull();
  });
});
