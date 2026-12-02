import "server-only";

import {
  getCareersPageSettings,
  replaceCareersPageSettingsCache,
  saveCareersPageSettings as saveMemory,
  type CareersPageSettings,
} from "@/lib/cms/repositories/careers-page-repository";
import {
  readCmsDocumentData,
  writeCmsDocumentData,
} from "@/lib/cms/server/cms-document.server";
import { readCmsDocumentChecked } from "@/lib/cms/server/strict-read";

export const CAREERS_PAGE_DOC_ID = "careers-page";

function isCareersPage(value: unknown): value is CareersPageSettings {
  return Boolean(
    value &&
      typeof value === "object" &&
      "introTitle" in value && "metaListTitle" in value
  );
}

export async function readCareersPageSettingsDurable(): Promise<CareersPageSettings> {
  const remote = await readCmsDocumentData(CAREERS_PAGE_DOC_ID);
  if (isCareersPage(remote)) {
    replaceCareersPageSettingsCache(remote);
  }
  return getCareersPageSettings();
}

/** Save baseline: throws on a failed read; the cache changes only on success. */
export async function readCareersPageSettingsStrict(): Promise<CareersPageSettings> {
  const remote = await readCmsDocumentChecked(CAREERS_PAGE_DOC_ID, isCareersPage);
  if (remote) replaceCareersPageSettingsCache(remote);
  return getCareersPageSettings();
}

export async function saveCareersPageSettingsDurable(
  settings: CareersPageSettings
): Promise<CareersPageSettings> {
  await readCareersPageSettingsStrict();
  const saved = saveMemory(settings);
  await writeCmsDocumentData(CAREERS_PAGE_DOC_ID, "careers", saved);
  return saved;
}
