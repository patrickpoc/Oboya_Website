import type { CmsLocale, LocalizedString } from "@/lib/cms/types";

export const BLOG_PAGE_TEXT_KEYS = [
  "heroTitle",
  "heroBody",
  "filterLabel",
  "filterAll",
  "emptyAll",
  "emptyCategory",
  "articleLabel",
  "featuredLabel",
  "readMore",
  "metaTitle",
  "metaDescription",
] as const;

export type BlogPageTextKey = (typeof BLOG_PAGE_TEXT_KEYS)[number];

export type BlogPageSettings = Record<BlogPageTextKey, LocalizedString> & {
  updatedAt: string;
};

const LOCALES: CmsLocale[] = ["en", "pt-BR", "es", "zh-CN"];

export const BLOG_PAGE_DEFAULT_TEXT = {
  "heroTitle": {
    "en": "Insights for a Changing Industry",
    "pt-BR": "Insights para uma Indústria em Transformação",
    "es": "Perspectivas para una Industria en Cambio",
    "zh-CN": "洞察变革中的行业"
  },
  "heroBody": {
    "en": "Ideas, trends, innovations, and practical knowledge from across the horticultural supply chain.",
    "pt-BR": "Ideias, tendências, inovações e conhecimento prático de toda a cadeia de suprimentos da horticultura.",
    "es": "Ideas, tendencias, innovaciones y conocimiento práctico de toda la cadena de suministro hortícola.",
    "zh-CN": "来自整个园艺供应链的理念、趋势、创新与实用知识。"
  },
  "filterLabel": {
    "en": "Filter by category",
    "pt-BR": "Filtrar por categoria",
    "es": "Filtrar por categoría",
    "zh-CN": "按类别筛选"
  },
  "filterAll": {
    "en": "All",
    "pt-BR": "Todas",
    "es": "Todas",
    "zh-CN": "全部"
  },
  "emptyAll": {
    "en": "No articles published yet.",
    "pt-BR": "Nenhum artigo publicado ainda.",
    "es": "Aún no hay artículos publicados.",
    "zh-CN": "尚未发布文章。"
  },
  "emptyCategory": {
    "en": "No articles in this category.",
    "pt-BR": "Nenhum artigo nesta categoria.",
    "es": "No hay artículos en esta categoría.",
    "zh-CN": "此类别下暂无文章。"
  },
  "articleLabel": {
    "en": "Article",
    "pt-BR": "Artigo",
    "es": "Artículo",
    "zh-CN": "文章"
  },
  "featuredLabel": {
    "en": "Featured",
    "pt-BR": "Destaque",
    "es": "Destacado",
    "zh-CN": "精选"
  },
  "readMore": {
    "en": "Read Article",
    "pt-BR": "Ler artigo",
    "es": "Leer artículo",
    "zh-CN": "阅读文章"
  },
  "metaTitle": {
    "en": "Insights for a Changing Industry",
    "pt-BR": "Insights para uma Indústria em Transformação",
    "es": "Perspectivas para una Industria en Cambio",
    "zh-CN": "洞察变革中的行业"
  },
  "metaDescription": {
    "en": "Ideas, trends, innovations, and practical knowledge from across the horticultural supply chain.",
    "pt-BR": "Ideias, tendências, inovações e conhecimento prático de toda a cadeia de suprimentos da horticultura.",
    "es": "Ideas, tendencias, innovaciones y conocimiento práctico de toda la cadena de suministro hortícola.",
    "zh-CN": "来自整个园艺供应链的理念、趋势、创新与实用知识。"
  }
} satisfies Record<BlogPageTextKey, LocalizedString>;

const defaultSettings = (): BlogPageSettings => normalizeBlogPageSettings({});

function normalizeLocalized(value: unknown, defaults: LocalizedString): LocalizedString {
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const out = {} as LocalizedString;
  for (const locale of LOCALES) {
    const raw = source[locale];
    out[locale] =
      typeof raw === "string" && raw.trim() ? raw.slice(0, 2000) : defaults[locale];
  }
  return out;
}

/** Fills missing/blank values with the seeded defaults so the public page never changes by accident. */
export function normalizeBlogPageSettings(input: unknown): BlogPageSettings {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out = {} as BlogPageSettings;
  for (const key of BLOG_PAGE_TEXT_KEYS) {
    out[key] = normalizeLocalized(raw[key], BLOG_PAGE_DEFAULT_TEXT[key]);
  }
  out.updatedAt = validUpdatedAt(raw.updatedAt);
  return out;
}

let cache: BlogPageSettings | null = null;

export function getBlogPageSettings(): BlogPageSettings {
  if (!cache) cache = defaultSettings();
  return cache;
}

export function replaceBlogPageSettingsCache(settings: BlogPageSettings) {
  cache = normalizeBlogPageSettings(settings);
}

export function saveBlogPageSettings(settings: BlogPageSettings): BlogPageSettings {
  const updated = { ...normalizeBlogPageSettings(settings), updatedAt: new Date().toISOString() };
  cache = updated;
  return updated;
}

function validUpdatedAt(value: unknown): string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value))
    ? value.slice(0, 40)
    : new Date().toISOString();
}
