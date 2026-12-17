import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => undefined }));
vi.mock("@/lib/supabase/admin", () => ({ createServiceClient: () => ({}), isServiceRoleConfigured: () => true }));

import { classifyDelivery, nextBackoffMinutes, OUTBOX_MAX_ATTEMPTS } from "../outbox.server";

describe("outbox retry policy", () => {
  it("2xx is sent", () => expect(classifyDelivery(200)).toBe("sent"));
  it("5xx, network and timeout retry", () => {
    for (const r of [500, 503, "network", "timeout"] as const) expect(classifyDelivery(r)).toBe("retry");
  });
  it("408 and 429 retry; other 4xx are final", () => {
    expect(classifyDelivery(408)).toBe("retry");
    expect(classifyDelivery(429)).toBe("retry");
    expect(classifyDelivery(400)).toBe("failed");
    expect(classifyDelivery(404)).toBe("failed");
    expect(classifyDelivery(422)).toBe("failed");
  });
  it("backs off exponentially then gives up", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(nextBackoffMinutes)).toEqual([1, 5, 15, 60, 120, 240, 480]);
    expect(nextBackoffMinutes(OUTBOX_MAX_ATTEMPTS)).toBeNull();
  });
});
