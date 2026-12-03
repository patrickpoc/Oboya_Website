import "server-only";

import {
  getContactPageSettings,
  normalizeContactPageSettings,
  replaceContactPageSettingsCache,
  saveContactPageSettings as saveMemory,
  type ContactPageSettings,
} from "@/lib/cms/repositories/contact-page-repository";
import {
  DEFAULT_CONTACT_TEAM,
  normalizeContactTeam,
  type ContactPerson,
} from "@/lib/cms/repositories/contact-team-repository";
import { readCmsDocumentData, writeCmsDocumentData } from "@/lib/cms/server/cms-document.server";
import { ApprovalError } from "@/lib/cms/server/approvals.server";
import { readCmsDocumentChecked } from "@/lib/cms/server/strict-read";

export const CONTACT_PAGE_DOC_ID = "contact-page";
const CONTACT_TEAM_DOC_ID = "contact-team";

function isContactPage(value: unknown): value is ContactPageSettings {
  return Boolean(value && typeof value === "object" && "introTitle" in value && "teamTitle" in value);
}

export async function readContactPageSettingsDurable(): Promise<ContactPageSettings> {
  const remote = await readCmsDocumentData(CONTACT_PAGE_DOC_ID);
  if (isContactPage(remote)) replaceContactPageSettingsCache(remote);
  return getContactPageSettings();
}

/** Save baseline: throws on a failed read; the cache changes only on success. */
export async function readContactPageSettingsStrict(): Promise<ContactPageSettings> {
  const remote = await readCmsDocumentChecked(CONTACT_PAGE_DOC_ID, isContactPage);
  if (remote) replaceContactPageSettingsCache(remote);
  return getContactPageSettings();
}

/** Throws a 400 listing the people whose region is not one of the filter ids. */
export function assertTeamRegions(team: ContactPerson[], filterIds: string[]): void {
  const orphans = team.filter((p) => !filterIds.includes(p.region));
  if (!orphans.length) return;
  const list = orphans.map((p) => `${p.name} (${p.region})`).join(", ");
  throw new ApprovalError(400, `These contacts use a region that is not a filter: ${list}. Reassign them first.`);
}

/** Duplicates readContactTeamStrict: importing contact-team.server here would be circular. */
async function readTeamStrict(): Promise<ContactPerson[]> {
  const remote = await readCmsDocumentChecked(CONTACT_TEAM_DOC_ID, Array.isArray);
  return remote ? normalizeContactTeam(remote) : DEFAULT_CONTACT_TEAM;
}

/** Blocks removing a filter that still has people (also re-checked when an approval is applied). */
export async function assertFiltersKeepTeam(settings: ContactPageSettings): Promise<void> {
  assertTeamRegions(await readTeamStrict(), settings.filters.map((f) => f.id));
}

export async function saveContactPageSettingsDurable(settings: ContactPageSettings): Promise<ContactPageSettings> {
  await readContactPageSettingsStrict();
  await assertFiltersKeepTeam(normalizeContactPageSettings(settings));
  const saved = saveMemory(settings);
  await writeCmsDocumentData(CONTACT_PAGE_DOC_ID, "website", saved);
  return saved;
}
