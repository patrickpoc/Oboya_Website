import { describe, expect, it } from "vitest";
import { parseSavedViewInput } from "@/lib/cms/saved-views";
import { DEFAULT_DPO_EMAIL, normalizeCmsSettings, parseCmsSettingsPatch } from "@/lib/cms/settings/privacy";
import { canAccess } from "@/lib/cms/permissions/matrix";
import { normalizeShopConfig } from "@/lib/cms/shop-config/defaults";
import { moduleForAdminPath } from "@/lib/cms/admin-path-module";

describe("saved views input", () => {
  it("accepts a valid view and rejects bad scope, name and columns", () => {
    expect(parseSavedViewInput({ scope: "customers", name: " Mine ", filters: { a: 1 }, columns: ["x"] }))
      .toMatchObject({ name: "Mine", shared: false, sort: null });
    expect(parseSavedViewInput({ scope: "users", name: "x" })).toBeNull();
    expect(parseSavedViewInput({ scope: "orders", name: "" })).toBeNull();
    expect(parseSavedViewInput({ scope: "orders", name: "x", columns: [1] })).toBeNull();
    expect(parseSavedViewInput({ scope: "orders", name: "x", filters: [] })).toBeNull();
  });
  it("partial updates only validate the provided keys", () => {
    expect(parseSavedViewInput({ name: "New" }, true)).toEqual({ name: "New" });
    expect(parseSavedViewInput({ shared: "yes" }, true)).toBeNull();
  });
});

describe("customers module", () => {
  it("follows the plan 7.1 matrix", () => {
    expect(canAccess("admin", "customers", "delete")).toBe(true);
    expect(canAccess("sales_manager", "customers", "edit")).toBe(true);
    expect(canAccess("sales_manager", "customers", "delete")).toBe(false);
    expect(canAccess("viewer", "customers", "view")).toBe(false);
    expect(canAccess("viewer", "customers", "edit")).toBe(false);
    expect(canAccess("recruiter", "customers", "view")).toBe(false);
  });
  it("maps admin paths", () => {
    expect(moduleForAdminPath("/admin/customers/abc")).toBe("customers");
    expect(moduleForAdminPath("/admin/orders")).toBe("customers");
  });
});

describe("rfq account config and dpo setting", () => {
  it("defaults and clamps", () => {
    expect(normalizeShopConfig({}).rfq).toMatchObject({ requireAccount: true, quoteValidityDays: 15, quoteReminderDays: 3 });
    expect(normalizeShopConfig({ rfq: { requireAccount: false, quoteValidityDays: 999, quoteReminderDays: -4 } }).rfq)
      .toMatchObject({ requireAccount: false, quoteValidityDays: 120, quoteReminderDays: 0 });
    expect(normalizeShopConfig({ rfq: { quoteValidityDays: "abc" } }).rfq.quoteValidityDays).toBe(15);
  });
  it("dpo email falls back and validates", () => {
    expect(normalizeCmsSettings(null).privacy.dpoEmail).toBe(DEFAULT_DPO_EMAIL);
    expect(normalizeCmsSettings({ privacy: { dpoEmail: "nope" } }).privacy.dpoEmail).toBe(DEFAULT_DPO_EMAIL);
    expect(parseCmsSettingsPatch({ privacy: { dpoEmail: "Dpo@Oboya.cc" } })).toEqual({ ok: true, dpoEmail: "dpo@oboya.cc" });
    expect(parseCmsSettingsPatch({ privacy: { dpoEmail: "x" } })).toEqual({ ok: false });
  });
});
