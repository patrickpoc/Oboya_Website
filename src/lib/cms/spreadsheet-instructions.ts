/** Which column the instructions block describes, and how to find its copy. */
export type SpreadsheetColumnRequirement = "required" | "optional" | "atLeastOne";

/** i18n key for a column header: "Crop/Culture" -> "cropCulture", "name_ptBR" -> "name_ptBR". */
export function instructionKey(header: string): string {
  const words = header.split(/[^A-Za-z0-9_]+/).filter(Boolean);
  return words
    .map((word, index) => {
      if (index > 0) return word.charAt(0).toUpperCase() + word.slice(1);
      return word === word.toUpperCase() ? word.toLowerCase() : word.charAt(0).toLowerCase() + word.slice(1);
    })
    .join("");
}

/** Import: SKU is mandatory; at least one name locale is mandatory (see bulk-import/validate.ts). */
export const IMPORT_COLUMN_REQUIREMENT: Record<string, SpreadsheetColumnRequirement> = {
  sku: "required",
  name_en: "atLeastOne",
  name_ptBR: "atLeastOne",
  name_es: "atLeastOne",
  name_zhCN: "atLeastOne",
};

/** Update: only SKU is mandatory; blank cells keep the current value. */
export const UPDATE_COLUMN_REQUIREMENT: Record<string, SpreadsheetColumnRequirement> = {
  SKU: "required",
};

/** Notes shared by both browser-generated templates (second "Instructions" sheet). */
export const LIST_COLUMN_NOTES: readonly string[] = [
  "Lists use ; between values (a | is accepted too). Categories, Subcategories, Application, Crop/Culture, Certifications, related_skus and video_urls are lists.",
  "Categories and Subcategories: the FIRST value is the primary one. The cell replaces the whole list. Every subcategory must belong to one of the product's categories.",
  "related_skus: SKUs of existing products (up to 24). They are shown first in the related-products carousel.",
  "video_urls: YouTube or Vimeo links, or https:// video files hosted in the media library (up to 6). Other hosts are rejected.",
  "swatch_type: color (a colored dot) or variation (1-2 letters, set in swatch_label). Use it on color SKU rows. default_swatch_label sets the letters of the base option on the parent row.",
  "desc_* accepts basic HTML (p, h2, h3, ul, ol, li, a, img, strong, em). Anything else is removed when saved and you get a warning.",
  "name_*, short_* and desc_* use the language codes en, ptBR, es and zhCN. Old column names such as Category and Subcategory keep working.",
];

/** Logistics columns, shared by both templates (Instructions sheet). */
export const LOGISTICS_COLUMN_NOTE =
  "Logistics columns (all optional): unit_*, case_* and pallet_* length/width/height in cm and gross/net weight in kg (decimal point or comma), units_per_case, cases_per_pallet (whole numbers), pallet_type (text), pallet_stackable (yes/no), hs_code (4 to 10 digits, dots allowed) and origin_iso (2-letter ISO code, e.g. BR). Volume in m3 is calculated automatically. In Bulk Update, blank cells keep the current value; on color rows they set that color's override.";
