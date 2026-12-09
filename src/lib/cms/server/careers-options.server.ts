import "server-only";

import {
  defaultCareersOptions,
  normalizeCareersOptions,
  type CareersOptions,
} from "@/lib/cms/careers/options";
import { readCmsDocumentData, writeCmsDocumentData } from "@/lib/cms/server/cms-document.server";
import { readCmsDocumentChecked } from "@/lib/cms/server/strict-read";

export const CAREERS_OPTIONS_DOC_ID = "careers-options";

function isCareersOptions(value: unknown): value is CareersOptions {
  return Boolean(value && typeof value === "object" && "lists" in value);
}

/** Public/display read: falls back to the seeded defaults. */
export async function readCareersOptionsDurable(): Promise<CareersOptions> {
  const remote = await readCmsDocumentData(CAREERS_OPTIONS_DOC_ID);
  return isCareersOptions(remote) ? normalizeCareersOptions(remote) : defaultCareersOptions();
}

/** Save/validation baseline: throws on a failed read. */
export async function readCareersOptionsStrict(): Promise<CareersOptions> {
  const remote = await readCmsDocumentChecked(CAREERS_OPTIONS_DOC_ID, isCareersOptions);
  return remote ? normalizeCareersOptions(remote) : defaultCareersOptions();
}

export async function saveCareersOptionsDurable(options: CareersOptions): Promise<CareersOptions> {
  const saved = { ...normalizeCareersOptions(options), updatedAt: new Date().toISOString() };
  await writeCmsDocumentData(CAREERS_OPTIONS_DOC_ID, "careers", saved);
  return saved;
}
