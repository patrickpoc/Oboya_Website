import type { FieldRef } from "@/lib/account/types";

export const LIGHT_FIELDS: FieldRef[] = ["fullName", "phone", "accountType", "legalName"];

export type SaveInput = {
  hasCompany: boolean;
  missing: FieldRef[];
  fullName: string;
  phone: string;
  accountType: "company" | "individual";
  legalName: string;
};

export type SaveRequest =
  | { ok: true; method: "POST" | "PATCH"; url: string; body: Record<string, unknown> }
  | { ok: false; error: "fullName" | "legalName" | "phone" };

/**
 * With a company, only the still-missing personal fields go to PATCH /api/account/profile (nothing else is
 * touched, an empty phone is never sent as null). Without one, the light step creates the first company.
 */
export function buildSaveRequest(i: SaveInput): SaveRequest {
  if (i.hasCompany) {
    const body: Record<string, unknown> = {};
    if (i.missing.includes("fullName")) {
      if (!i.fullName.trim()) return { ok: false, error: "fullName" };
      body.fullName = i.fullName;
    }
    if (i.missing.includes("phone")) {
      if (!i.phone.trim()) return { ok: false, error: "phone" };
      body.phone = i.phone;
    }
    return { ok: true, method: "PATCH", url: "/api/account/profile", body };
  }
  if (!i.fullName.trim()) return { ok: false, error: "fullName" };
  if (i.accountType === "company" && !i.legalName.trim()) return { ok: false, error: "legalName" };
  return {
    ok: true, method: "POST", url: "/api/account/company",
    body: { fullName: i.fullName, phone: i.phone, accountType: i.accountType, legalName: i.legalName },
  };
}
