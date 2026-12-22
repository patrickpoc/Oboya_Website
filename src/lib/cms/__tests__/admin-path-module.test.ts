import { describe, expect, it } from "vitest";
import { isAccessControlPath, moduleForAdminPath } from "@/lib/cms/admin-path-module";

describe("moduleForAdminPath", () => {
  it("resolves dotted ids to the owning module", () => {
    expect(moduleForAdminPath("/admin/marketplace/products/SKU.1.2/edit")).toBe("marketplace");
    expect(moduleForAdminPath("/admin/orders/ORD-2026.12")).toBe("customers");
    expect(moduleForAdminPath("/admin/users/a.b@c.com")).toBe("users");
    expect(moduleForAdminPath("/admin/settings/gateways/acc.1")).toBe("payments");
  });

  it("does not let a prefix lookalike match", () => {
    expect(moduleForAdminPath("/admin/usersx")).toBe("dashboard");
  });

  it("keeps super-admin areas out of the module map", () => {
    expect(moduleForAdminPath("/admin/audit-logs/x.y")).toBeNull();
    expect(isAccessControlPath("/admin/access-control/roles.v2")).toBe(true);
  });
});
