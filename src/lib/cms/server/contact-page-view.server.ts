import "server-only";

import {
  CONTACT_PAGE_IMAGE_KEYS,
  CONTACT_PAGE_TEXT_KEYS,
  type ContactPageSettings,
} from "@/lib/cms/repositories/contact-page-repository";
import type { LocalizedString } from "@/lib/cms/types";
import type { ContactView } from "@/lib/cms/contact-page-view";

const pick = (v: LocalizedString, locale: string) => (v as unknown as Record<string, string>)[locale] || v.en || "";

export function resolveContactView(s: ContactPageSettings, locale: string): ContactView {
  const text = {} as ContactView["text"];
  for (const key of CONTACT_PAGE_TEXT_KEYS) text[key] = pick(s[key], locale);
  const images = {} as ContactView["images"];
  for (const key of CONTACT_PAGE_IMAGE_KEYS) images[key] = s[key];
  return {
    text,
    images,
    regionIds: s.filters.map((f) => f.id),
    filters: s.filters.filter((f) => f.enabled).map((f) => ({ id: f.id, label: pick(f.label, locale) })),
  };
}
