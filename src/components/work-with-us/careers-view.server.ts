import "server-only";

import { CAREERS_PAGE_TEXT_KEYS } from "@/lib/cms/repositories/careers-page-defaults";
import type { CareersPageSettings } from "@/lib/cms/repositories/careers-page-repository";
import type { LocalizedString } from "@/lib/cms/types";
import {
  CAREERS_OPTION_LIST_KEYS,
  defaultCareersOptions,
  optionLabel,
  type CareersOptions,
} from "@/lib/cms/careers/options";
import type { CareersView } from "./careers-view";
import { countryName } from "./opening-format";

type ListItem = CareersView["benefits"][number];

const pick = (v: LocalizedString, locale: string) => (v as unknown as Record<string, string>)[locale] || v.en || "";

export function resolveCareersView(
  s: CareersPageSettings,
  locale: string,
  options: CareersOptions = defaultCareersOptions()
): CareersView {
  const text = {} as CareersView["text"];
  for (const key of CAREERS_PAGE_TEXT_KEYS) text[key] = pick(s[key], locale);
  const list = (items: CareersPageSettings["benefits"]): ListItem[] =>
    items.map((i) => ({ id: i.id, title: pick(i.title, locale), description: pick(i.description, locale) }));
  const opt: CareersView["opt"] = {};
  for (const [group, entries] of Object.entries(s.optionLabels)) {
    opt[group] = Object.fromEntries(Object.entries(entries).map(([id, v]) => [id, pick(v, locale)]));
  }
  // Managed lists (Careers -> Filters & options) own these labels, hidden entries included (stored openings).
  const order = {} as CareersView["order"];
  for (const key of CAREERS_OPTION_LIST_KEYS) {
    const items = options.lists[key];
    opt[key] = Object.fromEntries(
      items.map((i) => [i.id, optionLabel(i, locale, key === "country" ? countryName(i.id, locale) : undefined)])
    );
    order[key] = items.filter((i) => !i.hidden).map((i) => i.id);
  }
  return {
    text,
    opt,
    order,
    filters: { ...s.filtersEnabled, ...options.filters },
    photoUrl: s.photoUrl,
    benefits: list(s.benefits),
    processSteps: list(s.processSteps),
    thanksSteps: list(s.thanksSteps),
  };
}
