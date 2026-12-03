import "server-only";

import {
  getFooterSettings,
  replaceFooterSettingsCache,
  saveFooterSettings as saveMemory,
  type FooterSettings,
} from "@/lib/cms/repositories/footer-repository";
import {
  readCmsDocumentData,
  writeCmsDocumentData,
} from "@/lib/cms/server/cms-document.server";
import { readCmsDocumentChecked } from "@/lib/cms/server/strict-read";

export const FOOTER_DOC_ID = "site-footer";

function isFooter(value: unknown): value is FooterSettings {
  return Boolean(value && typeof value === "object" && "columns" in value);
}

/** Public read: tolerant, falls back to the built-in defaults. */
export async function readFooterSettingsDurable(): Promise<FooterSettings> {
  const remote = await readCmsDocumentData(FOOTER_DOC_ID);
  if (isFooter(remote)) replaceFooterSettingsCache(remote);
  return getFooterSettings();
}

/** Save baseline: throws on a failed read; the cache changes only on success. */
export async function readFooterSettingsStrict(): Promise<FooterSettings> {
  const remote = await readCmsDocumentChecked(FOOTER_DOC_ID, isFooter);
  if (remote) replaceFooterSettingsCache(remote);
  return getFooterSettings();
}

export async function saveFooterSettingsDurable(settings: FooterSettings): Promise<FooterSettings> {
  await readFooterSettingsStrict();
  const saved = saveMemory(settings);
  await writeCmsDocumentData(FOOTER_DOC_ID, "website", saved);
  return saved;
}
