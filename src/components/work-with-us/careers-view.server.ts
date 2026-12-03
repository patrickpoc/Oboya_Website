import "server-only";

import { CAREERS_PAGE_TEXT_KEYS } from "@/lib/cms/repositories/careers-page-defaults";
import type { CareersPageSettings } from "@/lib/cms/repositories/careers-page-repository";
import type { LocalizedString } from "@/lib/cms/types";
import type { CareersView } from "./careers-view";

type ListItem = CareersView["benefits"][number];

const pick = (v: LocalizedString, locale: string) => (v as unknown as Record<string, string>)[locale] || v.en || "";

export function resolveCareersView(s: CareersPageSettings, locale: string): CareersView {
  const text = {} as CareersView["text"];
  for (const key of CAREERS_PAGE_TEXT_KEYS) text[key] = pick(s[key], locale);
  const list = (items: CareersPageSettings["benefits"]): ListItem[] =>
    items.map((i) => ({ id: i.id, title: pick(i.title, locale), description: pick(i.description, locale) }));
  const opt: CareersView["opt"] = {};
  for (const [group, entries] of Object.entries(s.optionLabels)) {
    opt[group] = Object.fromEntries(Object.entries(entries).map(([id, v]) => [id, pick(v, locale)]));
  }
  return {
    text,
    opt,
    filters: s.filtersEnabled,
    photoUrl: s.photoUrl,
    benefits: list(s.benefits),
    processSteps: list(s.processSteps),
    thanksSteps: list(s.thanksSteps),
  };
}
