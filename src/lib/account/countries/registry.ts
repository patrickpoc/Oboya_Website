import { getWorldCountryByCode } from "@/lib/contact/world-countries";
import type { AccountType, TaxIdType } from "@/lib/account/types";
import {
  EU_COUNTRY_CODES, alnumUpper, digitsOnly, isValidCnpj, isValidCpf, isValidE164, isValidEin,
  isValidEuVat, isValidRfc, isValidUscc, normalizeCnpj, normalizeEuVat,
} from "./validators";

export const COUNTRY_RULE_VERSION = "2026-12-09.1";

export type DocumentRule = {
  id: string;
  /** DB column for the primary tax id, or `registration` for extras stored in `registration jsonb`. */
  storage: "tax_id" | "registration";
  taxIdType: TaxIdType;
  /** i18n key suffix: account.documents.<labelKey> */
  labelKey: string;
  appliesTo: AccountType;
  required: boolean | "beforeFirstOrder";
  maxLength: number;
  normalize: (v: string) => string;
  validate: (normalized: string) => boolean;
  mask: (normalized: string) => string;
};

export type State = { code: string; name: string };
export type AddressRule = {
  postalPattern: RegExp;
  postalRequired: boolean;
  states: State[] | "free";
  lines: 1 | 2;
  districtField: boolean;
};

export type CountryRule = {
  code: string;
  accountTypes: AccountType[];
  documents: DocumentRule[];
  address: AddressRule;
  dialCode: string;
  defaultCurrency: string;
  locale: "en" | "pt-BR" | "es" | "zh-CN";
  version: string;
};

const trimUpper = (v: string) => v.trim().toUpperCase();
const states = (pairs: string): State[] =>
  pairs.split("|").map((p) => {
    const [code, name] = p.split(":");
    return { code, name };
  });

const BR_STATES = states("AC:Acre|AL:Alagoas|AP:Amapá|AM:Amazonas|BA:Bahia|CE:Ceará|DF:Distrito Federal|ES:Espírito Santo|GO:Goiás|MA:Maranhão|MT:Mato Grosso|MS:Mato Grosso do Sul|MG:Minas Gerais|PA:Pará|PB:Paraíba|PR:Paraná|PE:Pernambuco|PI:Piauí|RJ:Rio de Janeiro|RN:Rio Grande do Norte|RS:Rio Grande do Sul|RO:Rondônia|RR:Roraima|SC:Santa Catarina|SP:São Paulo|SE:Sergipe|TO:Tocantins");
const US_STATES = states("AL:Alabama|AK:Alaska|AZ:Arizona|AR:Arkansas|CA:California|CO:Colorado|CT:Connecticut|DE:Delaware|DC:District of Columbia|FL:Florida|GA:Georgia|HI:Hawaii|ID:Idaho|IL:Illinois|IN:Indiana|IA:Iowa|KS:Kansas|KY:Kentucky|LA:Louisiana|ME:Maine|MD:Maryland|MA:Massachusetts|MI:Michigan|MN:Minnesota|MS:Mississippi|MO:Missouri|MT:Montana|NE:Nebraska|NV:Nevada|NH:New Hampshire|NJ:New Jersey|NM:New Mexico|NY:New York|NC:North Carolina|ND:North Dakota|OH:Ohio|OK:Oklahoma|OR:Oregon|PA:Pennsylvania|RI:Rhode Island|SC:South Carolina|SD:South Dakota|TN:Tennessee|TX:Texas|UT:Utah|VT:Vermont|VA:Virginia|WA:Washington|WV:West Virginia|WI:Wisconsin|WY:Wyoming");
const CN_STATES = states("BJ:Beijing|TJ:Tianjin|HE:Hebei|SX:Shanxi|NM:Inner Mongolia|LN:Liaoning|JL:Jilin|HL:Heilongjiang|SH:Shanghai|JS:Jiangsu|ZJ:Zhejiang|AH:Anhui|FJ:Fujian|JX:Jiangxi|SD:Shandong|HA:Henan|HB:Hubei|HN:Hunan|GD:Guangdong|GX:Guangxi|HI:Hainan|CQ:Chongqing|SC:Sichuan|GZ:Guizhou|YN:Yunnan|XZ:Tibet|SN:Shaanxi|GS:Gansu|QH:Qinghai|NX:Ningxia|XJ:Xinjiang|TW:Taiwan|HK:Hong Kong|MO:Macau");
const MX_STATES = states("AGU:Aguascalientes|BCN:Baja California|BCS:Baja California Sur|CAM:Campeche|CHP:Chiapas|CHH:Chihuahua|CMX:Ciudad de México|COA:Coahuila|COL:Colima|DUR:Durango|GUA:Guanajuato|GRO:Guerrero|HID:Hidalgo|JAL:Jalisco|MEX:Estado de México|MIC:Michoacán|MOR:Morelos|NAY:Nayarit|NLE:Nuevo León|OAX:Oaxaca|PUE:Puebla|QUE:Querétaro|ROO:Quintana Roo|SLP:San Luis Potosí|SIN:Sinaloa|SON:Sonora|TAB:Tabasco|TAM:Tamaulipas|TLA:Tlaxcala|VER:Veracruz|YUC:Yucatán|ZAC:Zacatecas");

const EU_POSTAL: Record<string, RegExp> = {
  AT: /^\d{4}$/, BE: /^\d{4}$/, BG: /^\d{4}$/, HR: /^\d{5}$/, CY: /^\d{4}$/, CZ: /^\d{3} ?\d{2}$/,
  DK: /^\d{4}$/, EE: /^\d{5}$/, FI: /^\d{5}$/, FR: /^\d{5}$/, DE: /^\d{5}$/, GR: /^\d{3} ?\d{2}$/,
  HU: /^\d{4}$/, IE: /^[A-Za-z]\d{2} ?[A-Za-z0-9]{4}$/, IT: /^\d{5}$/, LV: /^(LV-)?\d{4}$/,
  LT: /^(LT-)?\d{5}$/, LU: /^\d{4}$/, MT: /^[A-Za-z]{3} ?\d{2,4}$/, NL: /^\d{4} ?[A-Za-z]{2}$/,
  PL: /^\d{2}-?\d{3}$/, PT: /^\d{4}-?\d{3}$/, RO: /^\d{6}$/, SK: /^\d{3} ?\d{2}$/, SI: /^\d{4}$/,
  ES: /^\d{5}$/, SE: /^\d{3} ?\d{2}$/,
};

/** Progressive grouping: works on partial input so masks apply while typing. */
const group = (v: string, sizes: number[], seps: string[]) => {
  let out = "";
  let i = 0;
  sizes.forEach((n, k) => {
    const part = v.slice(i, i + n);
    if (!part) return;
    out += (k > 0 ? seps[k - 1] : "") + part;
    i += n;
  });
  return out + v.slice(i);
};
const maskCnpj = (v: string) => group(v, [2, 3, 3, 4, 2], [".", ".", "/", "-"]);
const maskCpf = (v: string) => group(v, [3, 3, 3, 2], [".", ".", "-"]);

const doc = (d: Partial<DocumentRule> & Pick<DocumentRule, "id" | "taxIdType" | "appliesTo" | "required" | "validate">): DocumentRule => ({
  storage: "tax_id", labelKey: d.id, maxLength: 32, normalize: trimUpper, mask: (v) => v, ...d,
});

const GENERIC_ADDRESS: AddressRule = {
  postalPattern: /^[A-Za-z0-9][A-Za-z0-9 -]{1,18}[A-Za-z0-9]$/, postalRequired: false, states: "free", lines: 2, districtField: false,
};
const BOTH: AccountType[] = ["company", "individual"];

const RULES: Record<string, CountryRule> = {};
const add = (code: string, r: Omit<CountryRule, "code" | "dialCode" | "version">) => {
  RULES[code] = { code, dialCode: getWorldCountryByCode(code)?.dial ?? "", version: COUNTRY_RULE_VERSION, ...r };
};

add("BR", {
  accountTypes: BOTH, defaultCurrency: "BRL", locale: "pt-BR",
  documents: [
    doc({ id: "cnpj", taxIdType: "cnpj", appliesTo: "company", required: "beforeFirstOrder", maxLength: 18, normalize: normalizeCnpj, validate: isValidCnpj, mask: maskCnpj }),
    doc({ id: "cpf", taxIdType: "cpf", appliesTo: "individual", required: "beforeFirstOrder", maxLength: 14, normalize: digitsOnly, validate: isValidCpf, mask: maskCpf }),
    doc({ id: "ie", storage: "registration", taxIdType: "other", appliesTo: "company", required: false, maxLength: 18, normalize: digitsOnly, validate: (v) => /^\d{8,14}$/.test(v) }),
  ],
  address: { postalPattern: /^\d{5}-?\d{3}$/, postalRequired: true, states: BR_STATES, lines: 2, districtField: true },
});
add("US", {
  accountTypes: BOTH, defaultCurrency: "USD", locale: "en",
  documents: [
    doc({ id: "ein", taxIdType: "ein", appliesTo: "company", required: false, maxLength: 10, normalize: (v) => { const d = digitsOnly(v); return d.length === 9 ? `${d.slice(0, 2)}-${d.slice(2)}` : v.trim(); }, validate: isValidEin }),
    doc({ id: "resale_certificate", storage: "registration", taxIdType: "other", appliesTo: "company", required: false, maxLength: 64, normalize: (v) => v.trim(), validate: (v) => v.length >= 3 }),
  ],
  address: { postalPattern: /^\d{5}(-\d{4})?$/, postalRequired: true, states: US_STATES, lines: 2, districtField: false },
});
add("CN", {
  accountTypes: ["company"], defaultCurrency: "CNY", locale: "zh-CN",
  documents: [doc({ id: "uscc", taxIdType: "uscc", appliesTo: "company", required: "beforeFirstOrder", maxLength: 18, normalize: alnumUpper, validate: isValidUscc })],
  address: { postalPattern: /^\d{6}$/, postalRequired: true, states: CN_STATES, lines: 2, districtField: true },
});
add("MX", {
  accountTypes: BOTH, defaultCurrency: "MXN", locale: "es",
  documents: [
    doc({ id: "rfc", taxIdType: "rfc", appliesTo: "company", required: "beforeFirstOrder", maxLength: 13, normalize: (v) => v.toUpperCase().replace(/[\s-]+/g, ""), validate: isValidRfc }),
    doc({ id: "rfc", taxIdType: "rfc", appliesTo: "individual", required: false, maxLength: 13, normalize: (v) => v.toUpperCase().replace(/[\s-]+/g, ""), validate: isValidRfc }),
  ],
  address: { postalPattern: /^\d{5}$/, postalRequired: true, states: MX_STATES, lines: 2, districtField: true },
});
for (const cc of EU_COUNTRY_CODES) {
  const eur = !["BG", "CZ", "DK", "HU", "PL", "RO", "SE"].includes(cc);
  const cur: Record<string, string> = { BG: "BGN", CZ: "CZK", DK: "DKK", HU: "HUF", PL: "PLN", RO: "RON", SE: "SEK" };
  add(cc, {
    accountTypes: BOTH, defaultCurrency: eur ? "EUR" : cur[cc], locale: cc === "ES" ? "es" : "en",
    documents: [
      doc({ id: "vat", taxIdType: "vat", appliesTo: "company", required: "beforeFirstOrder", maxLength: 16, normalize: (v) => normalizeEuVat(cc, v), validate: (v) => isValidEuVat(cc, v) }),
      doc({ id: "vat", taxIdType: "vat", appliesTo: "individual", required: false, maxLength: 16, normalize: (v) => normalizeEuVat(cc, v), validate: (v) => isValidEuVat(cc, v) }),
    ],
    address: { postalPattern: EU_POSTAL[cc], postalRequired: true, states: "free", lines: 2, districtField: false },
  });
}

function fallbackRule(code: string): CountryRule {
  return {
    code, accountTypes: BOTH, dialCode: getWorldCountryByCode(code)?.dial ?? "", defaultCurrency: "USD", locale: "en",
    version: COUNTRY_RULE_VERSION, address: GENERIC_ADDRESS,
    documents: BOTH.map((appliesTo) => doc({
      id: "tax_id", taxIdType: "other", appliesTo, required: false, maxLength: 32,
      normalize: (v) => v.trim(), validate: (v) => v.length >= 1 && v.length <= 32,
    })),
  };
}

/** Rule for an ISO alpha-2 code; unknown/other countries get the generic fallback. */
export function getCountryRule(code: string | null | undefined): CountryRule {
  const cc = (code ?? "").toUpperCase();
  return RULES[cc] ?? fallbackRule(cc || "ZZ");
}
export const hasSpecificRule = (code: string) => code.toUpperCase() in RULES;

export const documentsFor = (rule: CountryRule, type: AccountType) =>
  rule.documents.filter((d) => d.appliesTo === type);

export function validateDocument(rule: CountryRule, type: AccountType, id: string, raw: string): { ok: boolean; value: string } {
  const d = documentsFor(rule, type).find((x) => x.id === id);
  if (!d) return { ok: false, value: raw };
  const value = d.normalize(raw);
  return { ok: value.length <= d.maxLength && d.validate(value), value };
}

/** Masks a stored tax id for lists/logs: keeps the last 4 characters visible (S17). */
export function maskTaxId(value: string | null | undefined): string {
  if (!value) return "";
  const v = value.trim();
  if (v.length <= 4) return "•".repeat(v.length);
  return `${"•".repeat(Math.min(v.length - 4, 8))}${v.slice(-4)}`;
}

export const validatePhone = (rule: CountryRule, v: string) => isValidE164(v, rule.dialCode || undefined);

export type AddressInput = {
  line1?: string | null; city?: string | null; stateCode?: string | null; postalCode?: string | null;
  district?: string | null; countryCode?: string | null;
};
/** Returns invalid/missing address field names for the country (empty = valid). */
export function validateAddress(rule: CountryRule, a: AddressInput): string[] {
  const bad: string[] = [];
  if (!a.line1?.trim()) bad.push("line1");
  if (!a.city?.trim()) bad.push("city");
  const postal = a.postalCode?.trim() ?? "";
  if (postal ? !rule.address.postalPattern.test(postal) : rule.address.postalRequired) bad.push("postalCode");
  if (rule.address.states !== "free" && !rule.address.states.some((s) => s.code === a.stateCode)) bad.push("stateCode");
  if (rule.address.districtField && !a.district?.trim()) bad.push("district");
  if (a.countryCode && a.countryCode.toUpperCase() !== rule.code) bad.push("countryCode");
  return bad;
}
