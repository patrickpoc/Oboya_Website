import { describe, expect, it } from "vitest";
import {
  canAssignRole, focusTarget, canEditAddresses, canEditCompany, canModifyMember, inviteSchema, parseAddressInput, parseCompanyInput,
} from "@/lib/account/company.shared";
import { getCountryRule } from "@/lib/account/countries";

describe("role rules", () => {
  it("company editing is owner/admin; address editing adds buyer", () => {
    expect(["owner", "admin", "buyer", "viewer"].map((r) => canEditCompany(r as never))).toEqual([true, true, false, false]);
    expect(["owner", "admin", "buyer", "viewer"].map((r) => canEditAddresses(r as never))).toEqual([true, true, true, false]);
  });
  it("only owners hand out or touch owner roles", () => {
    expect(canAssignRole("owner", "owner")).toBe(true);
    expect(canAssignRole("admin", "owner")).toBe(false);
    expect(canAssignRole("admin", "admin")).toBe(true);
    expect(canAssignRole("buyer", "viewer")).toBe(false);
    expect(canModifyMember("admin", "owner")).toBe(false);
    expect(canModifyMember("admin", "buyer")).toBe(true);
    expect(canModifyMember("owner", "owner")).toBe(true);
  });
  it("invite schema lowercases and validates e-mail", () => {
    expect(inviteSchema.parse({ email: " A@B.Co ", role: "buyer" }).email).toBe("a@b.co");
    expect(inviteSchema.safeParse({ email: "x", role: "buyer" }).success).toBe(false);
    expect(inviteSchema.safeParse({ email: "a@b.co", role: "root" }).success).toBe(false);
  });
});

describe("parseCompanyInput", () => {
  const br = getCountryRule("BR");
  it("validates and normalizes BR documents per account type", () => {
    const ok = parseCompanyInput(br, { accountType: "company", legalName: "ACME", documents: { cnpj: "11.222.333/0001-81", ie: "123.456.789.000" }, phone: "+55 11 99999-0000" });
    expect(ok).toMatchObject({ ok: true, value: { tax_id: "11222333000181", tax_id_type: "cnpj", registration: { ie: "123456789000" }, phone_e164: "+5511999990000" } });
    expect(parseCompanyInput(br, { accountType: "individual", legalName: "Maria", documents: { cpf: "529.982.247-25" } })).toMatchObject({ ok: true, value: { tax_id: "52998224725", tax_id_type: "cpf" } });
    expect(parseCompanyInput(br, { accountType: "company", legalName: "ACME", documents: { cnpj: "123" } })).toEqual({ ok: false, fields: ["document:cnpj"] });
  });
  it("rejects account types the country does not allow and bad phone/website", () => {
    expect(parseCompanyInput(getCountryRule("CN"), { accountType: "individual", legalName: "X" })).toEqual({ ok: false, fields: ["accountType"] });
    expect(parseCompanyInput(br, { accountType: "company", legalName: "A", phone: "+1 555 0100 000", website: "not a url" }).ok).toBe(false);
    expect(parseCompanyInput(br, { accountType: "company", legalName: "" })).toEqual({ ok: false, fields: ["legalName"] });
  });
  it("keeps the label for generic tax ids and drops documents of the other account type", () => {
    const r = parseCompanyInput(getCountryRule("ZA"), { accountType: "company", legalName: "X", documents: { tax_id: "ab 123", cnpj: "x" }, taxIdLabel: "TIN" });
    expect(r).toMatchObject({ ok: true, value: { tax_id: "ab 123", tax_id_type: "other", tax_id_label: "TIN", registration: {} } });
    expect(parseCompanyInput(getCountryRule("DE"), { accountType: "company", legalName: "X", documents: { vat: "123456789" } })).toMatchObject({ ok: true, value: { tax_id: "DE123456789", tax_id_type: "vat" } });
  });
});

describe("parseAddressInput", () => {
  const base = { kind: "both", line1: "Rua A", city: "SP", stateCode: "sp", postalCode: "01310100", district: "Centro" };
  it("formats BR addresses and checks postal/state/district", () => {
    expect(parseAddressInput("BR", base)).toMatchObject({ ok: true, value: { postal_code: "01310-100", state_code: "SP", country_code: "BR" } });
    expect(parseAddressInput("BR", { ...base, postalCode: "1", stateCode: "XX", district: "" })).toEqual({ ok: false, fields: ["postalCode", "stateCode", "district"] });
  });
  it("US ZIP and free-state countries", () => {
    expect(parseAddressInput("US", { ...base, stateCode: "NY", postalCode: "10001-1234", district: "" }).ok).toBe(true);
    expect(parseAddressInput("DE", { kind: "shipping", line1: "Str 1", city: "Berlin", postalCode: "10115" }).ok).toBe(true);
    expect(parseAddressInput("DE", { kind: "shipping", line1: "Str 1", city: "Berlin", postalCode: "1011" }).ok).toBe(false);
  });
  it("default flags only apply to a matching kind", () => {
    const r = parseAddressInput("DE", { kind: "shipping", line1: "S", city: "B", postalCode: "10115", isDefaultBilling: true, isDefaultShipping: true });
    expect(r).toMatchObject({ ok: true, value: { is_default_billing: false, is_default_shipping: true } });
    expect(parseAddressInput("DE", { line1: "S", city: "B", postalCode: "10115" })).toEqual({ ok: false, fields: ["kind"] });
  });
});

describe("?focus= targets", () => {
  it("maps checkout/banner focus values to field ids", () => {
    expect(focusTarget("document:cnpj", ["cnpj", "ie"])).toBe("acct-doc-cnpj");
    expect(focusTarget("document", ["cpf"])).toBe("acct-doc-cpf");
    expect(focusTarget("legalName", [])).toBe("acct-legalName");
    expect(focusTarget("bogus", [])).toBeNull();
    expect(focusTarget(undefined, [])).toBeNull();
  });
});
