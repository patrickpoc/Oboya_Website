import { DEFAULT_SECTION_ORDER } from "@/lib/cms/repositories/about-page/defaults";
import type {
  AboutOrderableSectionId,
  AboutPageSettings,
} from "@/lib/cms/repositories/about-page/types";

/** Valid, de-duplicated order; unknown ids dropped, missing ones appended. */
export function normalizeSectionOrder(order: unknown): AboutOrderableSectionId[] {
  const valid = new Set<string>(DEFAULT_SECTION_ORDER);
  const seen = new Set<string>();
  const out: AboutOrderableSectionId[] = [];
  for (const id of Array.isArray(order) ? order : []) {
    if (typeof id === "string" && valid.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id as AboutOrderableSectionId);
    }
  }
  for (const id of DEFAULT_SECTION_ORDER) if (!seen.has(id)) out.push(id);
  return out;
}

/** Ids of the page blocks to render, in order, skipping disabled ones. */
export function getAboutRenderOrder(settings: AboutPageSettings): AboutOrderableSectionId[] {
  return normalizeSectionOrder(settings.sectionOrder).filter(
    (id) => settings.sections?.[id]?.enabled !== false
  );
}
