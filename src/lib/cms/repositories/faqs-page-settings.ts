import type { CmsLocale, LocalizedString } from "@/lib/cms/types";
import en from "../../../../messages/en/faqsPage.json";
import ptBR from "../../../../messages/pt-BR/faqsPage.json";
import es from "../../../../messages/es/faqsPage.json";
import zhCN from "../../../../messages/zh-CN/faqsPage.json";

/** Hero copy of the public FAQs page. */
export interface FaqsPageSettings {
  heroTitle: LocalizedString;
  heroSubtitle: LocalizedString;
}

const LOCALES: CmsLocale[] = ["en", "pt-BR", "es", "zh-CN"];
const MAX_TITLE = 300;
const MAX_SUBTITLE = 1000;

const MESSAGES: Record<CmsLocale, typeof en> = { "en": en, "pt-BR": ptBR, "es": es, "zh-CN": zhCN };
const fromMessages = (key: "heroTitle" | "heroSubtitle") =>
  Object.fromEntries(LOCALES.map((l) => [l, MESSAGES[l][key]])) as unknown as LocalizedString;

export const DEFAULT_FAQS_PAGE_SETTINGS: FaqsPageSettings = {
  heroTitle: fromMessages("heroTitle"),
  heroSubtitle: fromMessages("heroSubtitle"),
};

/** Blank or missing locales fall back to the default for that locale. */
function fill(value: unknown, fallback: LocalizedString, max: number): LocalizedString {
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const out = {} as LocalizedString;
  for (const locale of LOCALES) {
    const raw = source[locale];
    out[locale] = typeof raw === "string" && raw.trim() ? raw.slice(0, max) : fallback[locale];
  }
  return out;
}

export function normalizeFaqsPageSettings(raw: unknown): FaqsPageSettings {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    heroTitle: fill(src.heroTitle, DEFAULT_FAQS_PAGE_SETTINGS.heroTitle, MAX_TITLE),
    heroSubtitle: fill(src.heroSubtitle, DEFAULT_FAQS_PAGE_SETTINGS.heroSubtitle, MAX_SUBTITLE),
  };
}
