import "server-only";

import {
  readCmsDocumentData,
  writeCmsDocumentData,
} from "@/lib/cms/server/cms-document.server";
import { normalizeCmsSettings, type CmsSettings } from "@/lib/cms/settings/privacy";

const DOC_ID = "cms-settings";

export async function readCmsSettings(options?: { fresh?: boolean }): Promise<CmsSettings> {
  return normalizeCmsSettings(await readCmsDocumentData(DOC_ID, options));
}

export async function saveCmsSettings(settings: CmsSettings): Promise<void> {
  await writeCmsDocumentData(DOC_ID, "settings", normalizeCmsSettings(settings));
}

/** DPO contact for customer-facing copy and e-mail footers (never hardcoded in components). */
export async function readDpoEmail(): Promise<string> {
  return (await readCmsSettings()).privacy.dpoEmail;
}
