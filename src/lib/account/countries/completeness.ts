import type {
  Completeness, CustomerAddress, CustomerCompany, CustomerProfile, FieldRef,
} from "@/lib/account/types";
import { documentsFor, getCountryRule, validateAddress, validateDocument, validatePhone } from "./registry";

/** Fields still required to submit an RFQ for the profile's country (plan 2.7.1). Runs on client and server. */
export function profileCompleteness(
  profile: Pick<CustomerProfile, "countryCode" | "fullName" | "phoneE164"> | null,
  company: CustomerCompany | null,
  addresses: Pick<CustomerAddress, "kind" | "line1" | "city" | "stateCode" | "postalCode" | "district" | "countryCode">[]
): Completeness {
  const missing: FieldRef[] = [];
  if (!profile?.countryCode) return { complete: false, missing: ["country"] };
  const profileRule = getCountryRule(profile.countryCode);
  // Company, documents and addresses follow the company's country; only the phone follows the profile's.
  const rule = getCountryRule(company?.countryCode ?? profile.countryCode);

  if (!profile.fullName?.trim()) missing.push("fullName");
  if (!profile.phoneE164 || !validatePhone(profileRule, profile.phoneE164)) missing.push("phone");

  if (!company) {
    missing.push("accountType", "legalName");
  } else {
    if (!rule.accountTypes.includes(company.accountType)) missing.push("accountType");
    if (!company.legalName?.trim()) missing.push("legalName");
    for (const d of documentsFor(rule, company.accountType)) {
      const value = d.storage === "tax_id" ? company.taxId : company.registration?.[d.id];
      const present = !!value?.trim();
      if (present ? !validateDocument(rule, company.accountType, d.id, value!).ok : d.required === "beforeFirstOrder" || d.required === true) {
        missing.push(`document:${d.id}`);
      }
    }
  }

  const billing = addresses.filter((a) => a.kind === "billing" || a.kind === "both");
  if (!billing.some((a) => validateAddress(rule, a).length === 0)) missing.push("billingAddress");

  return { complete: missing.length === 0, missing };
}

/** `?focus=` value for the first missing field (every document maps to "document"). */
export function completenessFocus(missing: FieldRef[]): string | undefined {
  const first = missing[0];
  return first?.startsWith("document:") ? "document" : first;
}
