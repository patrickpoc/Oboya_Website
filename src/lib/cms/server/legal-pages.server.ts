import "server-only";

import {
  getLegalPageSettings,
  LEGAL_DOC_IDS,
  replaceLegalPageSettingsCache,
  saveLegalPageSettings as saveMemory,
  type LegalPageKind,
  type LegalPageSettings,
} from "@/lib/cms/repositories/legal-pages-repository";
import { readCmsDocumentData, writeCmsDocumentData } from "@/lib/cms/server/cms-document.server";
import { readCmsDocumentChecked } from "@/lib/cms/server/strict-read";

const isLegal = (value: unknown): value is LegalPageSettings =>
  Boolean(value && typeof value === "object" && "locales" in value);

export async function readLegalPageSettingsDurable(kind: LegalPageKind): Promise<LegalPageSettings> {
  const remote = await readCmsDocumentData(LEGAL_DOC_IDS[kind]);
  if (isLegal(remote)) replaceLegalPageSettingsCache(kind, remote);
  return getLegalPageSettings(kind);
}

/** Save baseline: throws on a failed read; the cache changes only on success. */
export async function readLegalPageSettingsStrict(kind: LegalPageKind): Promise<LegalPageSettings> {
  const remote = await readCmsDocumentChecked(LEGAL_DOC_IDS[kind], isLegal);
  if (remote) replaceLegalPageSettingsCache(kind, remote);
  return getLegalPageSettings(kind);
}

export async function saveLegalPageSettingsDurable(
  kind: LegalPageKind,
  settings: LegalPageSettings
): Promise<LegalPageSettings> {
  await readLegalPageSettingsStrict(kind);
  const saved = saveMemory(kind, settings);
  await writeCmsDocumentData(LEGAL_DOC_IDS[kind], "website", saved);
  return saved;
}
