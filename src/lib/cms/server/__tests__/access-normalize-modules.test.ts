import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("normalizeDoc missing modules", () => {
  it("fills missing modules from defaults without overwriting stored values", async () => {
    const { normalizeDoc } = await import("../access-control.server");
    const { BUILTIN_MATRIX } = await import("../../permissions/defaults");
    const doc = normalizeDoc({
      roles: [],
      matrix: { ceo: { blog: "none" }, cfo: { blog: "full" } },
    });
    expect(doc.matrix.ceo.customers).toEqual(BUILTIN_MATRIX.ceo.customers);
    expect(doc.matrix.ceo.blog).toBe("none");
    expect(doc.matrix.cfo.blog).toBe("full");
    expect(doc.matrix.viewer.customers).toBe("none");
  });
});
