import type { CareersOptionListKey } from "@/lib/cms/careers/options";
import type { CareersFilterKey, CareersPageTextKey } from "@/lib/cms/repositories/careers-page-repository";

type ListItem = { id: string; title: string; description: string };

/** Locale-resolved careers copy (plain data, safe to pass to client components). */
export type CareersView = {
  text: Record<CareersPageTextKey, string>;
  opt: Record<string, Record<string, string>>;
  filters: Record<CareersFilterKey, boolean>;
  /** Visible managed option ids per list, in admin order (public filter dropdowns). */
  order: Record<CareersOptionListKey, string[]>;
  photoUrl: string;
  benefits: ListItem[];
  processSteps: ListItem[];
  thanksSteps: ListItem[];
};

/** Replaces `{name}` placeholders with plain text values. */
export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (Object.hasOwn(vars, k) ? vars[k] : m));
}

export const optLabel = (c: CareersView, group: string, id: string) => c.opt[group]?.[id] ?? id;
