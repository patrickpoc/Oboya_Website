import "server-only";

import {
  getCaseStudiesPageSettings,
  replaceCaseStudiesPageSettingsCache,
  saveCaseStudiesPageSettings as saveMemory,
  type CaseStudiesPageSettings,
} from "@/lib/cms/repositories/case-studies-page-repository";
import {
  readCmsDocumentData,
  writeCmsDocumentData,
} from "@/lib/cms/server/cms-document.server";
import { readCmsDocumentChecked } from "@/lib/cms/server/strict-read";

export const CASE_STUDIES_PAGE_DOC_ID = "case-studies-page";

function isCaseStudiesPage(value: unknown): value is CaseStudiesPageSettings {
  return Boolean(
    value &&
      typeof value === "object" &&
      "heroTitle" in value && "metaTitle" in value
  );
}

export async function readCaseStudiesPageSettingsDurable(): Promise<CaseStudiesPageSettings> {
  const remote = await readCmsDocumentData(CASE_STUDIES_PAGE_DOC_ID);
  if (isCaseStudiesPage(remote)) {
    replaceCaseStudiesPageSettingsCache(remote);
  }
  return getCaseStudiesPageSettings();
}

/** Save baseline: throws on a failed read; the cache changes only on success. */
export async function readCaseStudiesPageSettingsStrict(): Promise<CaseStudiesPageSettings> {
  const remote = await readCmsDocumentChecked(CASE_STUDIES_PAGE_DOC_ID, isCaseStudiesPage);
  if (remote) replaceCaseStudiesPageSettingsCache(remote);
  return getCaseStudiesPageSettings();
}

export async function saveCaseStudiesPageSettingsDurable(
  settings: CaseStudiesPageSettings
): Promise<CaseStudiesPageSettings> {
  await readCaseStudiesPageSettingsStrict();
  const saved = saveMemory(settings);
  await writeCmsDocumentData(CASE_STUDIES_PAGE_DOC_ID, "case_studies", saved);
  return saved;
}
