import type { CmsModule } from "@/lib/cms/types";

export type ChangeTypeDefinition = {
  id: string;
  module: CmsModule;
  entityType: string;
  /** Route integration exists; false = registered for future use. */
  available: boolean;
};

export const CHANGE_TYPES = [
  { id: "marketplace.price", module: "marketplace", entityType: "product", available: true },
  { id: "marketplace.bulk_update", module: "marketplace", entityType: "product_batch", available: true },
  { id: "marketplace.product_edit", module: "marketplace", entityType: "product", available: true },
  { id: "marketplace.product_create", module: "marketplace", entityType: "product", available: true },
  { id: "marketplace.product_delete", module: "marketplace", entityType: "product", available: true },
  { id: "marketplace.countries", module: "marketplace", entityType: "countries", available: true },
  { id: "website.homepage", module: "website", entityType: "homepage", available: true },
  { id: "website.about", module: "website", entityType: "about_page", available: true },
  { id: "website.solutions", module: "website", entityType: "solutions_page", available: true },
  { id: "website.news_page", module: "website", entityType: "news_page", available: true },
  { id: "website.innovation_page", module: "website", entityType: "innovation_page", available: true },
  { id: "website.oboya_terra", module: "website", entityType: "oboya_terra", available: true },
  { id: "website.contact_team", module: "website", entityType: "contact_team", available: true },
  { id: "website.contact_page", module: "website", entityType: "contact_page", available: true },
  { id: "website.faqs", module: "website", entityType: "faq", available: true },
  { id: "website.header", module: "website", entityType: "header", available: true },
  { id: "website.footer", module: "website", entityType: "footer", available: true },
  { id: "website.terms", module: "website", entityType: "terms", available: true },
  { id: "website.privacy", module: "website", entityType: "privacy", available: true },
  { id: "website.seo", module: "website", entityType: "seo", available: false },
  { id: "website.pages", module: "website", entityType: "page", available: false },
  { id: "blog.upsert", module: "blog", entityType: "blog_post", available: true },
  { id: "blog.page", module: "blog", entityType: "blog_page", available: true },
  { id: "blog.delete", module: "blog", entityType: "blog_post", available: true },
  { id: "case_studies.page", module: "case_studies", entityType: "case_studies_page", available: true },
  { id: "case_studies.upsert", module: "case_studies", entityType: "case_study", available: true },
  { id: "case_studies.delete", module: "case_studies", entityType: "case_study", available: true },
  { id: "careers.page", module: "careers", entityType: "careers_page", available: true },
  { id: "careers.upsert", module: "careers", entityType: "job_opening", available: true },
  { id: "careers.delete", module: "careers", entityType: "job_opening", available: true },
] as const satisfies readonly ChangeTypeDefinition[];

export type ChangeTypeId = (typeof CHANGE_TYPES)[number]["id"];

const CHANGE_TYPE_IDS = new Set<string>(CHANGE_TYPES.map((c) => c.id));

export function isChangeTypeId(id: string): id is ChangeTypeId {
  return CHANGE_TYPE_IDS.has(id);
}

export function getChangeType(id: string): ChangeTypeDefinition | undefined {
  return CHANGE_TYPES.find((c) => c.id === id);
}

/** i18n key segment: "marketplace.price" -> "marketplace_price". */
export function changeTypeLabelKey(id: string): string {
  return id.replace(/\./g, "_");
}
