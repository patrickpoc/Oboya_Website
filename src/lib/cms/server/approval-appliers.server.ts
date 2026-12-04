import "server-only";

import type { ChangeTypeId } from "@/lib/cms/approvals/change-types";
import type {
  ChangeDiffEntry,
  ChangeRequest,
  ChangeRequestDiff,
} from "@/lib/cms/approvals/types";
import {
  applyPricePatch,
  deepEqual,
  diffJson,
  extractProductPrices,
  withPricesFrom,
  type ProductPricePatch,
} from "@/lib/cms/approvals/diff";
import type { StoreCountry } from "@/lib/cms/marketplace-countries";
import type { CmsProduct } from "@/lib/cms/repositories/product-repository";
import type { HomepageSettings } from "@/lib/cms/repositories/homepage-repository";
import type { AboutPageSettings } from "@/lib/cms/repositories/about-page-repository";
import type { SolutionsPageSettings } from "@/lib/cms/repositories/solutions-page-repository";
import type { LegalPageSettings } from "@/lib/cms/repositories/legal-pages-repository";
import type { InnovationPageSettings } from "@/lib/cms/repositories/innovation-page-repository";
import type { OboyaTerraSettings } from "@/lib/cms/repositories/oboya-terra-repository";
import type { CaseStudiesPageSettings } from "@/lib/cms/repositories/case-studies-page-repository";
import type { CareersPageSettings } from "@/lib/cms/repositories/careers-page-repository";
import type { BlogPageSettings } from "@/lib/cms/repositories/blog-page-repository";
import type { NewsPageSettings } from "@/lib/cms/repositories/news-page-repository";
import type { CmsFaqCategory, CmsFaqItem } from "@/lib/cms/repositories/faqs-repository";
import type { FaqsPageSettings } from "@/lib/cms/repositories/faqs-page-settings";
import type { CmsBlogPost } from "@/lib/cms/repositories/blog-repository";
import type { CmsCaseStudy } from "@/lib/cms/repositories/case-studies-repository";
import { readProductByIdStrict } from "@/lib/cms/server/products.server";
import { assertProductWriteValid } from "@/lib/cms/server/product-validation.server";
import {
  assertVariantChangesValid,
  createProductWrite,
  deleteProductWrite,
  mergeProductUpdate,
  invalidateCatalog,
  syncProductsFile,
  writeProduct,
} from "@/lib/cms/server/product-writes.server";

export type ProductEditPayload = { product: CmsProduct; preserveCurrentPrices: boolean };
export type ProductPricePayload = { productId: string; patch: ProductPricePatch };
export type CountriesChangePayload = { deactivate: string[]; remove: string[] };
export type ProductDeletePayload = { productId: string; hard: boolean };
export type BulkUpdatePayload = { products: CmsProduct[] };
export type FaqPayload =
  | { op: "save"; type: "category"; data: CmsFaqCategory }
  | { op: "save"; type: "faq"; data: CmsFaqItem }
  | { op: "save"; type: "page"; data: FaqsPageSettings }
  | { op: "delete"; type: "category" | "faq"; id: string };
export type DeleteByIdPayload = { id: string };

type Applier = {
  /** Returns human-readable conflict descriptions; empty = safe to apply. */
  detectConflicts(req: ChangeRequest): Promise<string[]>;
  /** Applies the proposed payload. May return an updated diff (bulk per-item results). */
  apply(req: ChangeRequest, options: { force: boolean }): Promise<ChangeRequestDiff | void>;
};

async function currentProduct(id: string) {
  // Strict: a failed read must leave the request open, not look like a missing product.
  return (await readProductByIdStrict(id)) ?? null;
}

/**
 * Requests created before brands were removed carry `brandId` in their snapshot. The read
 * path no longer returns it, so both sides drop it to avoid a false conflict.
 */
export function withoutLegacyBrand<T extends object | null | undefined>(product: T): T {
  if (!product || !("brandId" in product)) return product;
  const { brandId: _legacy, ...rest } = product as T & { brandId?: unknown };
  return rest as T;
}

function withoutPrices(product: CmsProduct | null | undefined) {
  if (!product) return null;
  return {
    ...product,
    prices: {},
    colorVariants: (product.colorVariants ?? []).map((v) => ({ ...v, prices: {} })),
  };
}

async function settingsDoc<T>(
  read: () => Promise<T>,
  save: (value: T) => Promise<unknown>,
  revalidate: () => void
): Promise<Applier> {
  return {
    async detectConflicts(req) {
      const current = await read();
      return deepEqual(current, req.snapshotBefore) ? [] : ["document"];
    },
    async apply(req) {
      await save(req.payloadProposed as T);
      try {
        revalidate();
      } catch {
        // Ignore when revalidation is unavailable.
      }
    },
  };
}

async function buildApplier(changeType: ChangeTypeId): Promise<Applier | null> {
  switch (changeType) {
    case "marketplace.price":
      return {
        async detectConflicts(req) {
          const payload = req.payloadProposed as ProductPricePayload;
          const current = await currentProduct(payload.productId);
          if (!current) return ["product_missing"];
          return deepEqual(extractProductPrices(current), req.snapshotBefore)
            ? []
            : ["prices"];
        },
        async apply(req) {
          const payload = req.payloadProposed as ProductPricePayload;
          const current = await currentProduct(payload.productId);
          if (!current) throw new Error("Product not found");
          await writeProduct(applyPricePatch(current, payload.patch), current);
        },
      };

    case "marketplace.product_edit":
      return {
        async detectConflicts(req) {
          const payload = req.payloadProposed as ProductEditPayload;
          const current = await currentProduct(payload.product.id);
          if (!current) return ["product_missing"];
          const snapshot = req.snapshotBefore as CmsProduct | null;
          const same = payload.preserveCurrentPrices
            ? deepEqual(
                withoutPrices(withoutLegacyBrand(current)),
                withoutPrices(withoutLegacyBrand(snapshot))
              )
            : deepEqual(withoutLegacyBrand(current), withoutLegacyBrand(snapshot));
          return same ? [] : ["product"];
        },
        async apply(req) {
          const payload = req.payloadProposed as ProductEditPayload;
          const current = await currentProduct(payload.product.id);
          const next = payload.preserveCurrentPrices
            ? withPricesFrom(payload.product, current)
            : payload.product;
          // Stored data may have changed since the request was made: re-check before writing.
          const valid = await assertProductWriteValid(next, current);
          await assertVariantChangesValid([{ incoming: valid, previous: current }]);
          await writeProduct(valid, current);
        },
      };

    case "marketplace.product_create":
      return {
        async detectConflicts(req) {
          const product = req.payloadProposed as CmsProduct;
          return (await currentProduct(product.id)) ? ["already_exists"] : [];
        },
        async apply(req) {
          const product = req.payloadProposed as CmsProduct;
          const valid = await assertProductWriteValid(product, null);
          await assertVariantChangesValid([{ incoming: valid, previous: null }]);
          await createProductWrite(valid);
        },
      };

    case "marketplace.countries":
      return {
        async detectConflicts(req) {
          const { readMarketplaceCurrenciesStrict } = await import(
            "@/lib/cms/server/marketplace-config.server"
          );
          const { detectCountryConflicts, parseCountryChanges } = await import(
            "@/lib/cms/marketplace-countries"
          );
          const changes = parseCountryChanges(req.payloadProposed);
          const current = await readMarketplaceCurrenciesStrict({ includeInactive: true });
          const snapshot = Array.isArray(req.snapshotBefore)
            ? (req.snapshotBefore as StoreCountry[])
            : [];
          return detectCountryConflicts(current.countries, snapshot, changes);
        },
        async apply(req) {
          const { readMarketplaceCurrenciesStrict, saveMarketplaceCurrencies } = await import(
            "@/lib/cms/server/marketplace-config.server"
          );
          const { applyRestrictiveCountryChanges, parseCountryChanges } = await import(
            "@/lib/cms/marketplace-countries"
          );
          const changes = parseCountryChanges(req.payloadProposed);
          const current = await readMarketplaceCurrenciesStrict({ includeInactive: true });
          await saveMarketplaceCurrencies({
            countries: applyRestrictiveCountryChanges(current.countries, changes),
            currencies: current.currencies,
          });
        },
      };

    case "marketplace.product_delete":
      return {
        async detectConflicts(req) {
          const payload = req.payloadProposed as ProductDeletePayload;
          return (await currentProduct(payload.productId)) ? [] : ["product_missing"];
        },
        async apply(req) {
          const payload = req.payloadProposed as ProductDeletePayload;
          await deleteProductWrite(payload.productId, payload.hard);
        },
      };

    case "marketplace.bulk_update":
      return {
        async detectConflicts(req) {
          const payload = req.payloadProposed as BulkUpdatePayload;
          const snapshots = (req.snapshotBefore ?? {}) as Record<string, CmsProduct | null>;
          const conflicts: string[] = [];
          for (const product of payload.products) {
            const current = await currentProduct(product.id);
            if (
              !deepEqual(
                withoutLegacyBrand(current),
                withoutLegacyBrand(snapshots[product.id] ?? null)
              )
            ) {
              conflicts.push(product.sku || product.id);
            }
          }
          return conflicts;
        },
        async apply(req) {
          const payload = req.payloadProposed as BulkUpdatePayload;
          const items = [...(req.diff.items ?? [])];
          let failed = 0;
          // Read every baseline before the first write: a read failure aborts
          // with nothing applied and the request stays open.
          const currents = new Map<string, CmsProduct | null>();
          for (const product of payload.products) {
            currents.set(product.id, await currentProduct(product.id));
          }
          // Re-check against today's catalog; a failure applies nothing and fails the request.
          const validated = new Map<string, CmsProduct>();
          for (const product of payload.products) {
            const previous = currents.get(product.id) ?? null;
            validated.set(
              product.id,
              await assertProductWriteValid(mergeProductUpdate(product, previous), previous)
            );
          }
          await assertVariantChangesValid(
            payload.products.map((product) => ({
              incoming: validated.get(product.id) as CmsProduct,
              previous: currents.get(product.id) ?? null,
            }))
          );
          for (const product of payload.products) {
            const item = items.find((i) => i.productId === product.id);
            try {
              const current = currents.get(product.id) ?? null;
              await writeProduct(validated.get(product.id) ?? mergeProductUpdate(product, current), current, {
                deferRevalidate: true,
                skipFileSync: true,
              });
              if (item) item.result = "SUCCESS";
            } catch (error) {
              failed += 1;
              if (item) {
                item.result = "FAILED";
                item.error = error instanceof Error ? error.message : "Failed";
              }
            }
          }
          await syncProductsFile();
          invalidateCatalog();
          if (failed === payload.products.length && failed > 0) {
            throw new Error("All products in the batch failed to apply");
          }
          return { ...req.diff, items };
        },
      };

    case "website.homepage": {
      const { readHomepageSettingsStrict, saveHomepageSettingsDurable } = await import(
        "@/lib/cms/server/homepage.server"
      );
      const { revalidateHomePages } = await import("@/lib/cms/revalidate-site");
      return settingsDoc<HomepageSettings>(
        readHomepageSettingsStrict,
        saveHomepageSettingsDurable,
        revalidateHomePages
      );
    }

    case "website.about": {
      const { readAboutPageSettingsStrict, saveAboutPageSettingsDurable } = await import(
        "@/lib/cms/server/about-page.server"
      );
      const { revalidateAboutPages } = await import("@/lib/cms/revalidate-site");
      return settingsDoc<AboutPageSettings>(
        readAboutPageSettingsStrict,
        saveAboutPageSettingsDurable,
        revalidateAboutPages
      );
    }

    case "website.solutions": {
      const { readSolutionsPageSettingsStrict, saveSolutionsPageSettingsDurable } =
        await import("@/lib/cms/server/solutions-page.server");
      const { revalidateSolutionsPages } = await import("@/lib/cms/revalidate-site");
      return settingsDoc<SolutionsPageSettings>(
        readSolutionsPageSettingsStrict,
        saveSolutionsPageSettingsDurable,
        revalidateSolutionsPages
      );
    }

    case "website.innovation_page": {
      const { readInnovationPageSettingsStrict, saveInnovationPageSettingsDurable } = await import(
        "@/lib/cms/server/innovation-page.server"
      );
      const { revalidateInnovationPages } = await import("@/lib/cms/revalidate-site");
      return settingsDoc<InnovationPageSettings>(
        readInnovationPageSettingsStrict,
        saveInnovationPageSettingsDurable,
        revalidateInnovationPages
      );
    }

    case "website.terms":
    case "website.privacy": {
      const kind = changeType === "website.terms" ? "terms" : "privacy";
      const { readLegalPageSettingsStrict, saveLegalPageSettingsDurable } = await import(
        "@/lib/cms/server/legal-pages.server"
      );
      const { revalidateLegalPages } = await import("@/lib/cms/revalidate-site");
      return settingsDoc<LegalPageSettings>(
        () => readLegalPageSettingsStrict(kind),
        (s) => saveLegalPageSettingsDurable(kind, s),
        () => revalidateLegalPages(kind)
      );
    }

    case "website.oboya_terra": {
      const { readOboyaTerraSettingsStrict, saveOboyaTerraSettingsDurable } = await import(
        "@/lib/cms/server/oboya-terra.server"
      );
      const { revalidateOboyaTerraPages } = await import("@/lib/cms/revalidate-site");
      return settingsDoc<OboyaTerraSettings>(
        readOboyaTerraSettingsStrict,
        saveOboyaTerraSettingsDurable,
        revalidateOboyaTerraPages
      );
    }

    case "website.header":
    case "website.footer": {
      const isHeader = changeType === "website.header";
      const { revalidateSiteLayout } = await import("@/lib/cms/revalidate-site");
      if (isHeader) {
        const m = await import("@/lib/cms/server/header.server");
        return settingsDoc(m.readHeaderSettingsStrict, m.saveHeaderSettingsDurable, revalidateSiteLayout);
      }
      const m = await import("@/lib/cms/server/footer.server");
      return settingsDoc(m.readFooterSettingsStrict, m.saveFooterSettingsDurable, revalidateSiteLayout);
    }

    case "case_studies.page": {
      const { readCaseStudiesPageSettingsStrict, saveCaseStudiesPageSettingsDurable } = await import(
        "@/lib/cms/server/case-studies-page.server"
      );
      const { revalidateCaseStudiesPages } = await import("@/lib/cms/revalidate-site");
      return settingsDoc<CaseStudiesPageSettings>(
        readCaseStudiesPageSettingsStrict,
        saveCaseStudiesPageSettingsDurable,
        revalidateCaseStudiesPages
      );
    }

    case "blog.page": {
      const { readBlogPageSettingsStrict, saveBlogPageSettingsDurable } = await import(
        "@/lib/cms/server/blog-page.server"
      );
      const { revalidateBlogPage } = await import("@/lib/cms/revalidate-site");
      return settingsDoc<BlogPageSettings>(
        readBlogPageSettingsStrict,
        saveBlogPageSettingsDurable,
        revalidateBlogPage
      );
    }

    case "careers.page": {
      const { readCareersPageSettingsStrict, saveCareersPageSettingsDurable } = await import(
        "@/lib/cms/server/careers-page.server"
      );
      const { revalidateCareersPage } = await import("@/lib/cms/revalidate-site");
      return settingsDoc<CareersPageSettings>(
        readCareersPageSettingsStrict,
        saveCareersPageSettingsDurable,
        revalidateCareersPage
      );
    }

    case "website.news_page": {
      const { readNewsPageSettingsStrict, saveNewsPageSettingsDurable } = await import(
        "@/lib/cms/server/news-page.server"
      );
      const { revalidateNewsPages } = await import("@/lib/cms/revalidate-site");
      return settingsDoc<NewsPageSettings>(
        readNewsPageSettingsStrict,
        saveNewsPageSettingsDurable,
        revalidateNewsPages
      );
    }

    case "website.contact_team": {
      const { readContactTeamStrict, saveContactTeamDurable } = await import(
        "@/lib/cms/server/contact-team.server"
      );
      const { revalidateContactPages } = await import("@/lib/cms/revalidate-site");
      return settingsDoc(readContactTeamStrict, saveContactTeamDurable, revalidateContactPages);
    }

    case "website.contact_page": {
      const { readContactPageSettingsStrict, saveContactPageSettingsDurable } = await import(
        "@/lib/cms/server/contact-page.server"
      );
      const { revalidateContactPages } = await import("@/lib/cms/revalidate-site");
      return settingsDoc(readContactPageSettingsStrict, saveContactPageSettingsDurable, revalidateContactPages);
    }

    case "website.faqs": {
      const faqs = await import("@/lib/cms/server/faqs.server");
      const { revalidateFaqPages } = await import("@/lib/cms/revalidate-site");
      const findCurrent = async (type: "category" | "faq", id: string) => {
        const doc = await faqs.readFaqsStrict();
        const list: Array<{ id: string }> = type === "category" ? doc.categories : doc.faqs;
        return list.find((x) => x.id === id) ?? null;
      };
      return {
        async detectConflicts(req) {
          const payload = req.payloadProposed as FaqPayload;
          if (payload.op === "save" && payload.type === "page") {
            const page = (await faqs.readFaqsStrict()).page ?? null;
            return deepEqual(page, req.snapshotBefore ?? null) ? [] : ["faq"];
          }
          const id = payload.op === "delete" ? payload.id : payload.data.id;
          const current = await findCurrent(payload.type, id);
          return deepEqual(current, req.snapshotBefore ?? null) ? [] : ["faq"];
        },
        async apply(req) {
          const payload = req.payloadProposed as FaqPayload;
          if (payload.op === "delete") {
            if (payload.type === "category") await faqs.deleteFaqCategoryDurable(payload.id);
            else await faqs.deleteFaqItemDurable(payload.id);
          } else if (payload.type === "page") {
            await faqs.saveFaqsPageDurable(payload.data);
          } else if (payload.type === "category") {
            await faqs.saveFaqCategoryDurable(payload.data);
          } else {
            await faqs.saveFaqItemDurable(payload.data);
          }
          revalidateFaqPages();
        },
      };
    }

    case "blog.upsert":
    case "blog.delete": {
      const blog = await import("@/lib/cms/server/blog-posts.server");
      const { revalidateBlogPages } = await import("@/lib/cms/revalidate-site");
      const find = async (id: string) =>
        (await blog.readBlogPostsStrict()).find((p) => p.id === id) ?? null;
      return {
        async detectConflicts(req) {
          return deepEqual(await find(req.entityId), req.snapshotBefore ?? null) ? [] : ["post"];
        },
        async apply(req) {
          if (changeType === "blog.delete") {
            const existing = await find(req.entityId);
            await blog.deleteBlogPostDurable(req.entityId);
            revalidateBlogPages(existing?.slug);
            return;
          }
          const saved = await blog.saveBlogPostDurable(req.payloadProposed as CmsBlogPost);
          revalidateBlogPages(saved.slug);
        },
      };
    }

    case "case_studies.upsert":
    case "case_studies.delete": {
      const studies = await import("@/lib/cms/server/case-studies.server");
      const { revalidateCaseStudyPages } = await import("@/lib/cms/revalidate-site");
      const find = async (id: string) =>
        (await studies.readCaseStudiesStrict()).find((s) => s.id === id) ?? null;
      return {
        async detectConflicts(req) {
          return deepEqual(await find(req.entityId), req.snapshotBefore ?? null)
            ? []
            : ["case_study"];
        },
        async apply(req) {
          if (changeType === "case_studies.delete") {
            const existing = await find(req.entityId);
            await studies.deleteCaseStudyDurable(req.entityId);
            revalidateCaseStudyPages(existing?.slug);
            return;
          }
          const saved = await studies.saveCaseStudyDurable(
            req.payloadProposed as CmsCaseStudy
          );
          revalidateCaseStudyPages(saved.slug);
        },
      };
    }

    case "careers.upsert":
    case "careers.delete": {
      const careers = await import("@/lib/cms/server/careers-openings.server");
      return {
        async detectConflicts(req) {
          return deepEqual(await careers.getOpening(req.entityId), req.snapshotBefore ?? null)
            ? []
            : ["job_opening"];
        },
        async apply(req) {
          if (changeType === "careers.delete") {
            await careers.deleteOpening(req.entityId);
            return;
          }
          await careers.saveOpening(req.payloadProposed, { id: req.requestedBy });
        },
      };
    }

    default:
      return null;
  }
}

export async function getApplier(changeType: ChangeTypeId): Promise<Applier | null> {
  return buildApplier(changeType);
}

/** Diff between the live entity and the proposal (shown on conflicts). */
export async function currentVsProposed(req: ChangeRequest): Promise<ChangeDiffEntry[]> {
  switch (req.changeType) {
    case "marketplace.price": {
      const payload = req.payloadProposed as ProductPricePayload;
      const current = await currentProduct(payload.productId);
      return diffJson(extractProductPrices(current), payload.patch);
    }
    case "marketplace.product_edit": {
      const payload = req.payloadProposed as ProductEditPayload;
      return diffJson(
        withoutLegacyBrand(await currentProduct(payload.product.id)),
        withoutLegacyBrand(payload.product)
      );
    }
    case "website.homepage": {
      const { readHomepageSettingsStrict } = await import("@/lib/cms/server/homepage.server");
      return diffJson(await readHomepageSettingsStrict(), req.payloadProposed);
    }
    case "website.about": {
      const { readAboutPageSettingsStrict } = await import("@/lib/cms/server/about-page.server");
      return diffJson(await readAboutPageSettingsStrict(), req.payloadProposed);
    }
    case "website.solutions": {
      const { readSolutionsPageSettingsStrict } = await import(
        "@/lib/cms/server/solutions-page.server"
      );
      return diffJson(await readSolutionsPageSettingsStrict(), req.payloadProposed);
    }
    case "website.innovation_page": {
      const { readInnovationPageSettingsStrict } = await import(
        "@/lib/cms/server/innovation-page.server"
      );
      return diffJson(await readInnovationPageSettingsStrict(), req.payloadProposed);
    }
    case "website.terms":
    case "website.privacy": {
      const { readLegalPageSettingsStrict } = await import("@/lib/cms/server/legal-pages.server");
      return diffJson(
        await readLegalPageSettingsStrict(req.changeType === "website.terms" ? "terms" : "privacy"),
        req.payloadProposed
      );
    }
    case "website.oboya_terra": {
      const { readOboyaTerraSettingsStrict } = await import("@/lib/cms/server/oboya-terra.server");
      return diffJson(await readOboyaTerraSettingsStrict(), req.payloadProposed);
    }
    case "website.header": {
      const { readHeaderSettingsStrict } = await import("@/lib/cms/server/header.server");
      return diffJson(await readHeaderSettingsStrict(), req.payloadProposed);
    }
    case "website.footer": {
      const { readFooterSettingsStrict } = await import("@/lib/cms/server/footer.server");
      return diffJson(await readFooterSettingsStrict(), req.payloadProposed);
    }
    case "case_studies.page": {
      const { readCaseStudiesPageSettingsStrict } = await import(
        "@/lib/cms/server/case-studies-page.server"
      );
      return diffJson(await readCaseStudiesPageSettingsStrict(), req.payloadProposed);
    }
    case "blog.page": {
      const { readBlogPageSettingsStrict } = await import("@/lib/cms/server/blog-page.server");
      return diffJson(await readBlogPageSettingsStrict(), req.payloadProposed);
    }
    case "careers.page": {
      const { readCareersPageSettingsStrict } = await import("@/lib/cms/server/careers-page.server");
      return diffJson(await readCareersPageSettingsStrict(), req.payloadProposed);
    }
    case "website.news_page": {
      const { readNewsPageSettingsStrict } = await import("@/lib/cms/server/news-page.server");
      return diffJson(await readNewsPageSettingsStrict(), req.payloadProposed);
    }
    case "website.contact_team": {
      const { readContactTeamStrict } = await import("@/lib/cms/server/contact-team.server");
      return diffJson(await readContactTeamStrict(), req.payloadProposed);
    }
    case "website.contact_page": {
      const { readContactPageSettingsStrict } = await import("@/lib/cms/server/contact-page.server");
      return diffJson(await readContactPageSettingsStrict(), req.payloadProposed);
    }
    case "blog.upsert": {
      const blog = await import("@/lib/cms/server/blog-posts.server");
      const current =
        (await blog.readBlogPostsStrict()).find((p) => p.id === req.entityId) ??
        null;
      return diffJson(current, req.payloadProposed);
    }
    case "case_studies.upsert": {
      const studies = await import("@/lib/cms/server/case-studies.server");
      const current =
        (await studies.readCaseStudiesStrict()).find((s) => s.id === req.entityId) ?? null;
      return diffJson(current, req.payloadProposed);
    }
    case "careers.upsert": {
      const careers = await import("@/lib/cms/server/careers-openings.server");
      return diffJson(await careers.getOpening(req.entityId), req.payloadProposed);
    }
    default:
      return [];
  }
}
