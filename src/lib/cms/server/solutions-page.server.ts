import "server-only";

import {
  getSolutionsPageSettings,
  normalizeSolutionsPageSettings,
  replaceSolutionsPageSettingsCache,
  saveSolutionsPageSettings as saveMemory,
  type SolutionsPageSettings,
} from "@/lib/cms/repositories/solutions-page-repository";
import {
  readCmsDocumentData,
  writeCmsDocumentData,
} from "@/lib/cms/server/cms-document.server";
import { readCmsDocumentChecked } from "@/lib/cms/server/strict-read";
import { readCaseStudiesStrict } from "@/lib/cms/server/case-studies.server";
import { ApprovalError } from "@/lib/cms/server/approvals.server";
import { findUnknownFeaturedIds } from "@/lib/cms/solutions-featured";

export const SOLUTIONS_DOC_ID = "solutions-page";

function isSolutions(value: unknown): value is SolutionsPageSettings {
  return Boolean(value && typeof value === "object" && "hero" in value && "banners" in value);
}

export async function readSolutionsPageSettingsDurable(): Promise<SolutionsPageSettings> {
  const remote = await readCmsDocumentData(SOLUTIONS_DOC_ID);
  if (isSolutions(remote)) {
    replaceSolutionsPageSettingsCache(remote);
    return getSolutionsPageSettings();
  }
  return getSolutionsPageSettings();
}

/** Save baseline: throws on a failed read; the cache changes only on success. */
export async function readSolutionsPageSettingsStrict(): Promise<SolutionsPageSettings> {
  const remote = await readCmsDocumentChecked(SOLUTIONS_DOC_ID, isSolutions);
  if (remote) replaceSolutionsPageSettingsCache(remote);
  return getSolutionsPageSettings();
}

export async function saveSolutionsPageSettingsDurable(
  settings: SolutionsPageSettings
): Promise<SolutionsPageSettings> {
  const previous = await readSolutionsPageSettingsStrict();
  const next = normalizeSolutionsPageSettings(settings);
  await assertFeaturedCaseStudiesValid(next, previous);
  const saved = saveMemory(next);
  await writeCmsDocumentData(SOLUTIONS_DOC_ID, "website", saved);
  return saved;
}

/**
 * Newly added featured ids must be existing, published case studies (400 otherwise).
 * Already-saved ids are tolerated, and an empty/unreadable list never blocks a save.
 */
export async function assertFeaturedCaseStudiesValid(
  next: SolutionsPageSettings,
  previous: SolutionsPageSettings
): Promise<void> {
  let studies: Awaited<ReturnType<typeof readCaseStudiesStrict>> = [];
  try {
    studies = await readCaseStudiesStrict();
  } catch {
    return;
  }
  if (studies.length === 0) return;
  const bad = findUnknownFeaturedIds(next, previous, studies);
  if (bad.length) {
    throw new ApprovalError(
      400,
      `Featured case studies must exist and be published: ${bad.join(", ")}`
    );
  }
}
