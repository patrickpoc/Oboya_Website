import "server-only";

import {
  getInnovationPageSettings,
  replaceInnovationPageSettingsCache,
  saveInnovationPageSettings as saveMemory,
  type InnovationPageSettings,
} from "@/lib/cms/repositories/innovation-page-repository";
import {
  readCmsDocumentData,
  writeCmsDocumentData,
} from "@/lib/cms/server/cms-document.server";
import { readCmsDocumentChecked } from "@/lib/cms/server/strict-read";

export const INNOVATION_PAGE_DOC_ID = "innovation-page";

function isInnovation(value: unknown): value is InnovationPageSettings {
  return Boolean(value && typeof value === "object" && "heroTitle" in value);
}

export async function readInnovationPageSettingsDurable(): Promise<InnovationPageSettings> {
  const remote = await readCmsDocumentData(INNOVATION_PAGE_DOC_ID);
  if (isInnovation(remote)) replaceInnovationPageSettingsCache(remote);
  return getInnovationPageSettings();
}

/** Save baseline: throws on a failed read; the cache changes only on success. */
export async function readInnovationPageSettingsStrict(): Promise<InnovationPageSettings> {
  const remote = await readCmsDocumentChecked(INNOVATION_PAGE_DOC_ID, isInnovation);
  if (remote) replaceInnovationPageSettingsCache(remote);
  return getInnovationPageSettings();
}

export async function saveInnovationPageSettingsDurable(
  settings: InnovationPageSettings
): Promise<InnovationPageSettings> {
  await readInnovationPageSettingsStrict();
  const saved = saveMemory(settings);
  await writeCmsDocumentData(INNOVATION_PAGE_DOC_ID, "website", saved);
  return saved;
}
