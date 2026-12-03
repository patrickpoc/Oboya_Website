import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const h = vi.hoisted(() => {
  class CasdoorLinkError extends Error {
    constructor(
      public readonly code: string,
      message: string
    ) {
      super(message);
    }
  }
  return { CasdoorLinkError, approve: vi.fn(), reject: vi.fn() };
});

vi.mock("@/lib/cms/server/casdoor.server", () => ({
  CasdoorLinkError: h.CasdoorLinkError,
  approveCasdoorRequest: h.approve,
  rejectCasdoorRequest: h.reject,
}));
vi.mock("@/lib/cms/server/require-cms-auth", () => ({
  cmsGuardSuperAdmin: async () => ({ user: { id: "root", name: "Root" } }),
}));
vi.mock("@/lib/cms/permissions/access-store", () => ({
  getRoleDefinition: (role: string) => (role === "viewer" ? { active: true } : undefined),
}));

const ID = "11111111-1111-1111-1111-111111111111";
const ctx = { params: Promise.resolve({ id: ID }) };

function patch(body: unknown) {
  return new Request(`http://localhost/api/cms/casdoor-access/${ID}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("PATCH /api/cms/casdoor-access/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("approves with the audited actor name", async () => {
    h.approve.mockResolvedValue({ id: ID, status: "approved" });
    const { PATCH } = await import("../route");
    const res = await PATCH(patch({ action: "approve", role: "viewer", note: " ok " }), ctx);
    expect(res.status).toBe(200);
    expect(h.approve).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: ID, actorId: "root", actorName: "Root", role: "viewer", note: "ok" })
    );
  });

  it("answers 404 when the request was already claimed (approval race)", async () => {
    h.approve.mockRejectedValue(new h.CasdoorLinkError("not_found", "already reviewed"));
    const { PATCH } = await import("../route");
    const res = await PATCH(patch({ action: "approve", role: "viewer" }), ctx);
    expect(res.status).toBe(404);
  });

  it("validates the body: action enum, role, note length", async () => {
    const { PATCH } = await import("../route");
    expect((await PATCH(patch({ action: "delete" }), ctx)).status).toBe(400);
    expect((await PATCH(patch({ action: "approve" }), ctx)).status).toBe(400);
    expect((await PATCH(patch({ action: "reject", note: "x".repeat(501) }), ctx)).status).toBe(400);
    expect((await PATCH(patch({ action: "approve", role: "nope" }), ctx)).status).toBe(400);
    expect(h.approve).not.toHaveBeenCalled();
    expect(h.reject).not.toHaveBeenCalled();
  });

  it("never leaks raw database errors", async () => {
    h.reject.mockRejectedValue(new h.CasdoorLinkError("request_failed", 'relation "x" does not exist'));
    const { PATCH } = await import("../route");
    const res = await PATCH(patch({ action: "reject" }), ctx);
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("relation");
  });
});
