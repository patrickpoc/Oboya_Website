import { describe, expect, it } from "vitest";
import { buildSaveRequest } from "../completeness-save";

const base = { fullName: "", phone: "", accountType: "company" as const, legalName: "" };

describe("CompletenessCard save request", () => {
  it("with a company never requires or sends legalName/accountType, only missing fields via PATCH", () => {
    const r = buildSaveRequest({ ...base, hasCompany: true, missing: ["phone", "document:cnpj"], fullName: "Ana", phone: "+5511987654321" });
    expect(r).toEqual({ ok: true, method: "PATCH", url: "/api/account/profile", body: { phone: "+5511987654321" } });
  });
  it("requires each missing personal field but not company fields", () => {
    expect(buildSaveRequest({ ...base, hasCompany: true, missing: ["fullName"] })).toEqual({ ok: false, error: "fullName" });
    expect(buildSaveRequest({ ...base, hasCompany: true, missing: ["phone"] })).toEqual({ ok: false, error: "phone" });
    expect(buildSaveRequest({ ...base, hasCompany: true, missing: ["fullName"], fullName: "Ana" }).ok).toBe(true);
  });
  it("without a company creates it and requires the legal name for company accounts", () => {
    const m = ["fullName", "accountType", "legalName"] as const;
    expect(buildSaveRequest({ ...base, hasCompany: false, missing: [...m], fullName: "Ana" })).toEqual({ ok: false, error: "legalName" });
    const ok = buildSaveRequest({ ...base, hasCompany: false, missing: [...m], fullName: "Ana", legalName: "ACME" });
    expect(ok).toMatchObject({ ok: true, method: "POST", url: "/api/account/company" });
  });
});
