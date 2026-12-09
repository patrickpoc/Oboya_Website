import { describe, expect, it } from "vitest";
import {
  getCountryRule, isValidCnpj, isValidCpf, isValidE164, isValidEin, isValidEuVat, isValidRfc, isValidUscc,
  maskTaxId, normalizeEuVat, profileCompleteness, validateAddress, validateDocument, validatePhone,
} from "@/lib/account/countries";
import type { CustomerCompany } from "@/lib/account/types";

describe("tax id validators", () => {
  it("CNPJ numeric and alphanumeric checksums", () => {
    expect(isValidCnpj("11.222.333/0001-81")).toBe(true);
    expect(isValidCnpj("12.ABC.345/01DE-35")).toBe(true);
    expect(isValidCnpj("11.222.333/0001-82")).toBe(false);
    expect(isValidCnpj("00000000000000")).toBe(false);
  });
  it("CPF checksum", () => {
    expect(isValidCpf("529.982.247-25")).toBe(true);
    expect(isValidCpf("529.982.247-24")).toBe(false);
    expect(isValidCpf("111.111.111-11")).toBe(false);
  });
  it("EIN", () => {
    expect(isValidEin("12-3456789")).toBe(true);
    expect(isValidEin("123456789")).toBe(true);
    expect(isValidEin("12-345678")).toBe(false);
  });
  it("EU VAT format", () => {
    expect(isValidEuVat("DE", "DE 123456789")).toBe(true);
    expect(isValidEuVat("DE", "123456789")).toBe(true);
    expect(isValidEuVat("NL", "NL123456789B01")).toBe(true);
    expect(isValidEuVat("GR", "EL123456789")).toBe(true);
    expect(isValidEuVat("FR", "FR12345678901")).toBe(true);
    expect(isValidEuVat("DE", "DE12345")).toBe(false);
    expect(isValidEuVat("BR", "BR123")).toBe(false);
    expect(normalizeEuVat("PT", "501 964 843")).toBe("PT501964843");
  });
  it("CN USCC checksum", () => {
    expect(isValidUscc("91350100M000100Y43")).toBe(true);
    expect(isValidUscc("91350100M000100Y44")).toBe(false);
    expect(isValidUscc("123")).toBe(false);
  });
  it("MX RFC", () => {
    expect(isValidRfc("GODE561231GR8")).toBe(true);
    expect(isValidRfc("GODE561231GR9")).toBe(false);
    expect(isValidRfc("XAXX010101000")).toBe(true);
    expect(isValidRfc("GODE561331GR8")).toBe(false);
  });
  it("E.164", () => {
    expect(isValidE164("+5511987654321")).toBe(true);
    expect(isValidE164("+5511987654321", "+1")).toBe(false);
    expect(isValidE164("5511987654321")).toBe(false);
    expect(isValidE164("+0123456789")).toBe(false);
    expect(isValidE164("+123")).toBe(false);
  });
});

describe("country registry", () => {
  it("postal patterns", () => {
    const ok = (cc: string, p: string, extra = {}) =>
      validateAddress(getCountryRule(cc), { line1: "x", city: "y", postalCode: p, stateCode: "SP", district: "d", ...extra }).includes("postalCode");
    expect(ok("BR", "01310-100")).toBe(false);
    expect(ok("BR", "1310")).toBe(true);
    expect(ok("US", "94105-1234", { stateCode: "CA" })).toBe(false);
    expect(ok("US", "9410")).toBe(true);
    expect(ok("CN", "100000")).toBe(false);
    expect(ok("MX", "06600")).toBe(false);
    expect(ok("NL", "1011 AB")).toBe(false);
    expect(ok("PT", "1000-001")).toBe(false);
    expect(ok("ZZ", "")).toBe(false);
  });
  it("validates document per account type and normalizes", () => {
    const br = getCountryRule("BR");
    expect(validateDocument(br, "company", "cnpj", "11.222.333/0001-81")).toEqual({ ok: true, value: "11222333000181" });
    expect(validateDocument(br, "individual", "cpf", "529.982.247-25").ok).toBe(true);
    expect(validateDocument(br, "individual", "cnpj", "11222333000181").ok).toBe(false);
    expect(validateDocument(getCountryRule("JP"), "company", "tax_id", "T1234567890123").ok).toBe(true);
  });
  it("fallback and EU rules", () => {
    expect(getCountryRule("JP").documents.every((d) => d.id === "tax_id" && d.required === false)).toBe(true);
    expect(getCountryRule("DE").documents[0].id).toBe("vat");
    expect(getCountryRule("CN").accountTypes).toEqual(["company"]);
    expect(validatePhone(getCountryRule("BR"), "+5511987654321")).toBe(true);
    expect(validatePhone(getCountryRule("BR"), "+14155550123")).toBe(false);
  });
  it("masks tax ids", () => {
    expect(maskTaxId("11222333000181")).toBe("••••••••0181");
    expect(maskTaxId("123")).toBe("•••");
    expect(maskTaxId(null)).toBe("");
  });
});

describe("profileCompleteness", () => {
  const profile = { countryCode: "BR", fullName: "Ana", phoneE164: "+5511987654321" };
  const company = (over: Partial<CustomerCompany> = {}): CustomerCompany => ({
    id: "c", accountType: "company", legalName: "ACME", tradeName: null, countryCode: "BR", taxId: "11222333000181",
    taxIdType: "cnpj", taxIdLabel: null, registration: {}, website: null, phoneE164: null, defaultCurrency: null,
    status: "active", completedAt: null, ...over,
  });
  const addr = { kind: "billing" as const, line1: "Av Paulista 1", city: "São Paulo", stateCode: "SP", postalCode: "01310-100", district: "Bela Vista", countryCode: "BR" };

  it("complete BR company", () => {
    expect(profileCompleteness(profile, company(), [addr])).toEqual({ complete: true, missing: [] });
  });
  it("lists what is missing", () => {
    const r = profileCompleteness({ ...profile, phoneE164: null }, company({ taxId: null, taxIdType: null }), []);
    expect(r.missing).toEqual(["phone", "document:cnpj", "billingAddress"]);
  });
  it("rejects an invalid stored document and no company", () => {
    expect(profileCompleteness(profile, company({ taxId: "11222333000182" }), [addr]).missing).toEqual(["document:cnpj"]);
    expect(profileCompleteness(profile, null, [addr]).missing).toEqual(["accountType", "legalName"]);
    expect(profileCompleteness({ countryCode: "", fullName: null, phoneE164: null }, null, []).missing).toEqual(["country"]);
  });
  it("fallback country needs no document; individual needs CPF in BR", () => {
    const jp = { countryCode: "JP", fullName: "A", phoneE164: "+81312345678" };
    expect(profileCompleteness(jp, company({ countryCode: "JP", taxId: null, taxIdType: null }), [{ ...addr, countryCode: "JP", stateCode: null, postalCode: "100-0001" }]).complete).toBe(true);
    expect(profileCompleteness(profile, company({ accountType: "individual", taxId: null, taxIdType: null }), [addr]).missing).toEqual(["document:cpf"]);
  });
  it("uses the company country for documents/address and the profile country only for the phone", () => {
    const us = { countryCode: "US", fullName: "Ana", phoneE164: "+12025550123" };
    expect(profileCompleteness(us, company(), [addr]).missing).toEqual([]);
    expect(profileCompleteness(us, company({ taxId: null, taxIdType: null }), [addr]).missing).toEqual(["document:cnpj"]);
    expect(profileCompleteness({ ...us, phoneE164: "+5511987654321" }, company(), [addr]).missing).toEqual(["phone"]);
  });
});
