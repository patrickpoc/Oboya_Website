import "server-only";

import {
  getHeaderSettings,
  replaceHeaderSettingsCache,
  saveHeaderSettings as saveMemory,
  type HeaderSettings,
} from "@/lib/cms/repositories/header-repository";
import {
  readCmsDocumentData,
  writeCmsDocumentData,
} from "@/lib/cms/server/cms-document.server";
import { readCmsDocumentChecked } from "@/lib/cms/server/strict-read";

export const HEADER_DOC_ID = "site-header";

function isHeader(value: unknown): value is HeaderSettings {
  return Boolean(value && typeof value === "object" && "leftLinks" in value);
}

/** Public read: tolerant, falls back to the built-in defaults. */
export async function readHeaderSettingsDurable(): Promise<HeaderSettings> {
  const remote = await readCmsDocumentData(HEADER_DOC_ID);
  if (isHeader(remote)) replaceHeaderSettingsCache(remote);
  return getHeaderSettings();
}

/** Save baseline: throws on a failed read; the cache changes only on success. */
export async function readHeaderSettingsStrict(): Promise<HeaderSettings> {
  const remote = await readCmsDocumentChecked(HEADER_DOC_ID, isHeader);
  if (remote) replaceHeaderSettingsCache(remote);
  return getHeaderSettings();
}

export async function saveHeaderSettingsDurable(settings: HeaderSettings): Promise<HeaderSettings> {
  await readHeaderSettingsStrict();
  const saved = saveMemory(settings);
  await writeCmsDocumentData(HEADER_DOC_ID, "website", saved);
  return saved;
}
