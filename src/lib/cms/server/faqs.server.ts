import "server-only";

import {
  getCategories,
  getFaqs,
  getDefaultFaqCategories,
  getDefaultFaqItems,
  replaceFaqsCache,
  saveCategory as saveCategoryMemory,
  saveFaq as saveFaqMemory,
  deleteCategory as deleteCategoryMemory,
  deleteFaq as deleteFaqMemory,
  type CmsFaqCategory,
  type CmsFaqItem,
} from "@/lib/cms/repositories/faqs-repository";
import {
  readCmsDocumentData,
  writeCmsDocumentData,
} from "@/lib/cms/server/cms-document.server";
import {
  DEFAULT_FAQS_PAGE_SETTINGS,
  normalizeFaqsPageSettings,
  type FaqsPageSettings,
} from "@/lib/cms/repositories/faqs-page-settings";
import { readCmsDocumentChecked } from "@/lib/cms/server/strict-read";
export const FAQS_DOC_ID = "faqs";

type FaqsDoc = {
  categories: CmsFaqCategory[];
  faqs: CmsFaqItem[];
  /** Ids of deleted categories/FAQs, so seed merging never resurrects them. */
  deletedIds?: string[];
  /** Hero copy of the public FAQs page. */
  page?: FaqsPageSettings;
};

let deletedIds = new Set<string>();
/** Kept so that saving a category or FAQ writes the hero back instead of dropping it. */
let pageSettings: FaqsPageSettings = normalizeFaqsPageSettings(DEFAULT_FAQS_PAGE_SETTINGS);

function isFaqsDoc(value: unknown): value is FaqsDoc {
  if (!value || typeof value !== "object") return false;
  const doc = value as FaqsDoc;
  return Array.isArray(doc.categories) && Array.isArray(doc.faqs);
}

/** Add any seed FAQs/categories missing from a stored CMS document (by id). */
function mergeMissingSeeds(doc: FaqsDoc): { doc: FaqsDoc; changed: boolean } {
  deletedIds = new Set(
    (Array.isArray(doc.deletedIds) ? doc.deletedIds : []).filter((x): x is string => typeof x === "string")
  );
  const categoryIds = new Set(doc.categories.map((c) => c.id));
  const faqIds = new Set(doc.faqs.map((f) => f.id));
  const missingCategories = getDefaultFaqCategories().filter(
    (c) => !categoryIds.has(c.id) && !deletedIds.has(c.id)
  );
  const missingFaqs = getDefaultFaqItems().filter(
    (f) => !faqIds.has(f.id) && !deletedIds.has(f.id)
  );
  if (missingCategories.length === 0 && missingFaqs.length === 0) {
    return { doc, changed: false };
  }
  return {
    changed: true,
    doc: {
      categories: [...doc.categories, ...missingCategories],
      faqs: [...doc.faqs, ...missingFaqs],
    },
  };
}

async function persistCurrent(): Promise<FaqsDoc> {
  const doc: FaqsDoc = {
    categories: getCategories(),
    faqs: getFaqs(),
    deletedIds: [...deletedIds],
    page: pageSettings,
  };
  await writeCmsDocumentData(FAQS_DOC_ID, "website", doc);
  return doc;
}

/**
 * Missing seeds are merged in memory on read and persisted by the next admin
 * save; public (ISR) renders must not write or invalidate cache.
 */
export async function readFaqsDurable(): Promise<FaqsDoc> {
  const remote = await readCmsDocumentData(FAQS_DOC_ID);
  if (isFaqsDoc(remote)) {
    replaceFaqsCache(mergeMissingSeeds(remote).doc);
    pageSettings = normalizeFaqsPageSettings(remote.page);
  }
  return { categories: getCategories(), faqs: getFaqs(), page: pageSettings };
}

/** Save baseline: throws on a failed read; the cache changes only on success. */
export async function readFaqsStrict(): Promise<FaqsDoc> {
  const remote = await readCmsDocumentChecked(FAQS_DOC_ID, isFaqsDoc);
  if (remote) {
    replaceFaqsCache(mergeMissingSeeds(remote).doc);
    pageSettings = normalizeFaqsPageSettings(remote.page);
  } else {
    deletedIds = new Set();
    pageSettings = normalizeFaqsPageSettings(undefined);
  }
  return { categories: getCategories(), faqs: getFaqs(), page: pageSettings };
}

export async function saveFaqCategoryDurable(
  category: CmsFaqCategory
): Promise<CmsFaqCategory> {
  await readFaqsStrict();
  const saved = saveCategoryMemory(category);
  await persistCurrent();
  return saved;
}

export async function saveFaqItemDurable(faq: CmsFaqItem): Promise<CmsFaqItem> {
  await readFaqsStrict();
  const saved = saveFaqMemory(faq);
  await persistCurrent();
  return saved;
}

export async function deleteFaqCategoryDurable(id: string): Promise<boolean> {
  await readFaqsStrict();
  const before = getFaqs().map((f) => f.id);
  const ok = deleteCategoryMemory(id);
  if (ok) {
    const after = new Set(getFaqs().map((f) => f.id));
    deletedIds.add(id);
    before.filter((fid) => !after.has(fid)).forEach((fid) => deletedIds.add(fid));
  }
  if (ok) await persistCurrent();
  return ok;
}

export async function deleteFaqItemDurable(id: string): Promise<boolean> {
  await readFaqsStrict();
  const ok = deleteFaqMemory(id);
  if (ok) deletedIds.add(id);
  if (ok) await persistCurrent();
  return ok;
}

export async function saveFaqsPageDurable(page: FaqsPageSettings): Promise<FaqsPageSettings> {
  await readFaqsStrict();
  pageSettings = normalizeFaqsPageSettings(page);
  await persistCurrent();
  return pageSettings;
}
