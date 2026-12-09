import type { CmsLocale, LocalizedString } from "@/lib/cms/types";
import { sanitizeCmsHref } from "@/lib/cms/sanitize-href";
import { sanitizeSiteImageUrl } from "@/lib/cms/media-url";
import { buildShopHrefForSolution } from "@/lib/solutions/solutions-shop-linking";
import en from "../../../../messages/en/oboyaTerraPage.json";
import ptBR from "../../../../messages/pt-BR/oboyaTerraPage.json";
import es from "../../../../messages/es/oboyaTerraPage.json";
import zhCN from "../../../../messages/zh-CN/oboyaTerraPage.json";

export interface OboyaTerraShopTarget {
  categoryId?: string;
  subcategoryId?: string;
}

export interface OboyaTerraBlock {
  id: string;
  title: LocalizedString;
  description: LocalizedString;
  image: string;
  shop: OboyaTerraShopTarget;
}

export interface OboyaTerraWhyItem {
  id: string;
  title: LocalizedString;
  body: LocalizedString;
  imageAlt: LocalizedString;
  image: string;
}

export const OBOYA_TERRA_MAX_RELATED = 3;

export interface OboyaTerraRelated {
  title: LocalizedString;
  /** Manual picks; remaining insight slots auto-fill with posts mentioning Terra. */
  caseStudyIds: string[];
  insightIds: string[];
}

const RELATED_TITLE: LocalizedString = {
  en: "Featured Case Studies & Related Insights",
  "pt-BR": "Estudos de Caso em Destaque e Insights Relacionados",
  es: "Casos de Estudio Destacados e Insights Relacionados",
  "zh-CN": "精选案例研究与相关洞察",
};

function relatedIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  for (const v of value) if (typeof v === "string" && v.trim()) seen.add(v.trim().slice(0, 200));
  return [...seen].slice(0, OBOYA_TERRA_MAX_RELATED);
}

export interface OboyaTerraSettings {
  meta: { title: LocalizedString; description: LocalizedString };
  hero: { title: LocalizedString; body: LocalizedString; image: string };
  explore: { title: LocalizedString; cta: LocalizedString };
  /** 1 to OBOYA_TERRA_MAX_WHY_ITEMS entries. */
  why: { title: LocalizedString; items: OboyaTerraWhyItem[] };
  cta: { title: LocalizedString; body: LocalizedString; button: LocalizedString; href: string; image: string };
  blocks: OboyaTerraBlock[];
  exploreShop: OboyaTerraShopTarget;
  /** "Featured Case Studies & Related Insights" grid before the CTA. */
  related: OboyaTerraRelated;
  updatedAt: string;
}

/** Localized view of the page copy for one locale (what the public page renders). */
export interface OboyaTerraPageContent {
  metaTitle: string;
  metaDescription: string;
  hero: { title: string; body: string; image: string };
  explore: { title: string; cta: string };
  why: { title: string; items: Array<{ id: string; title: string; body: string; imageAlt: string; image: string }> };
  cta: { title: string; body: string; button: string; href: string; image: string };
}

const LOCALES: CmsLocale[] = ["en", "pt-BR", "es", "zh-CN"];
export const OBOYA_TERRA_MAX_WHY_ITEMS = 6;
const MAX_SHORT = 300;
const MAX_LONG = 3000;
const MAX_HREF = 500;
const MAX_BLOCKS = 12;
const MAX_ID = 120;
const MAX_TITLE = 200;
const MAX_DESCRIPTION = 1000;

type Seed = [string, LocalizedString, LocalizedString, string];

const SEEDS: Seed[] = [
  [
    "propagation",
    { "en": "Propagation", "pt-BR": "Propagação", "es": "Propagación", "zh-CN": "繁殖" },
    {
      "en": "Solutions developed to support healthy propagation, root initiation, and early-stage plant development.",
      "pt-BR": "Soluções desenvolvidas para apoiar a propagação saudável, o enraizamento e o desenvolvimento inicial das plantas.",
      "es": "Soluciones desarrolladas para favorecer una propagación saludable, el enraizamiento y el desarrollo temprano de las plantas.",
      "zh-CN": "专为支持健康繁殖、生根启动和植物早期发育而开发的解决方案。",
    },
    "/assets/solutions/flowers/propagation.jpg",
  ],
  [
    "growing-containers",
    { "en": "Growing Containers", "pt-BR": "Recipientes de Cultivo", "es": "Contenedores de Cultivo", "zh-CN": "种植容器" },
    {
      "en": "Designed to support plant health, operational efficiency and evolving sustainability objectives.",
      "pt-BR": "Projetados para apoiar a saúde das plantas, a eficiência operacional e metas de sustentabilidade em constante evolução.",
      "es": "Diseñados para favorecer la salud de las plantas, la eficiencia operativa y los objetivos de sostenibilidad en evolución.",
      "zh-CN": "旨在支持植物健康、运营效率以及不断发展的可持续发展目标。",
    },
    "/assets/solutions/vegetables/growing.jpg",
  ],
  [
    "decorative-retail",
    {
      "en": "Decorative & Retail Solutions",
      "pt-BR": "Soluções Decorativas e para Varejo",
      "es": "Soluciones Decorativas y para Retail",
      "zh-CN": "装饰与零售解决方案",
    },
    {
      "en": "Products that combine plant performance with attractive presentation.",
      "pt-BR": "Produtos que combinam desempenho para as plantas com uma apresentação atraente.",
      "es": "Productos que combinan el rendimiento de las plantas con una presentación atractiva.",
      "zh-CN": "兼具植物生长性能与美观展示效果的产品。",
    },
    "/assets/solutions/flowers/retail-v2.jpg",
  ],
  [
    "logistics-containers",
    {
      "en": "Logistics-Optimized Containers",
      "pt-BR": "Recipientes Otimizados para Logística",
      "es": "Contenedores Optimizados para Logística",
      "zh-CN": "物流优化容器",
    },
    {
      "en": "Solutions developed to improve transportation efficiency, handling and space utilization.",
      "pt-BR": "Soluções desenvolvidas para melhorar a eficiência do transporte, o manuseio e o aproveitamento de espaço.",
      "es": "Soluciones desarrolladas para mejorar la eficiencia del transporte, la manipulación y el aprovechamiento del espacio.",
      "zh-CN": "专为提升运输效率、搬运便利性和空间利用率而开发的解决方案。",
    },
    "/assets/solutions/vegetables/transport.jpg",
  ],
  [
    "specialized-growing",
    {
      "en": "Specialized Growing Solutions",
      "pt-BR": "Soluções de Cultivo Especializadas",
      "es": "Soluciones de Cultivo Especializadas",
      "zh-CN": "专业种植解决方案",
    },
    {
      "en": "Containers developed for specific crops, growing systems, and operational requirements.",
      "pt-BR": "Recipientes desenvolvidos para culturas, sistemas de cultivo e requisitos operacionais específicos.",
      "es": "Contenedores desarrollados para cultivos, sistemas de cultivo y requisitos operativos específicos.",
      "zh-CN": "针对特定作物、种植系统和运营需求而开发的容器。",
    },
    "/assets/solutions/vegetables/growing.jpg",
  ],
];

type Messages = typeof en;
const MESSAGES: Record<CmsLocale, Messages> = { "en": en, "pt-BR": ptBR, "es": es, "zh-CN": zhCN };

function L(pick: (m: Messages) => string): LocalizedString {
  return Object.fromEntries(LOCALES.map((l) => [l, pick(MESSAGES[l])])) as unknown as LocalizedString;
}

const HERO_IMAGE = "/assets/innovation/oboya-terra.jpg";
const WHY_IMAGE = "/assets/homepage/capabilities-partnerships.jpg";
const CTA_IMAGE = "/assets/homepage/cta-flowers-field.jpg";
const CTA_HREF = "/contact#contact-form";

export const DEFAULT_OBOYA_TERRA_SETTINGS: OboyaTerraSettings = {
  meta: {
    title: L((m) => m.metaTitle),
    description: L((m) => m.heroBody.split("\n\n")[1]),
  },
  hero: { title: L((m) => m.heroTitle), body: L((m) => m.heroBody), image: HERO_IMAGE },
  explore: { title: L((m) => m.explore.title), cta: L((m) => m.explore.cta) },
  why: {
    title: L((m) => m.why.title),
    items: en.why.items.map((_, i) => ({
      id: `why-${i + 1}`,
      title: L((m) => m.why.items[i].title),
      body: L((m) => m.why.items[i].body),
      imageAlt: L((m) => m.why.items[i].imageAlt),
      image: WHY_IMAGE,
    })),
  },
  cta: {
    title: L((m) => m.cta.title),
    body: L((m) => m.cta.body),
    button: L((m) => m.cta.button),
    href: CTA_HREF,
    image: CTA_IMAGE,
  },
  blocks: SEEDS.map(([id, title, description, image]) => ({
    id,
    title,
    description,
    image,
    shop: {},
  })),
  exploreShop: {},
  related: { title: RELATED_TITLE, caseStudyIds: [], insightIds: [] },
  updatedAt: "",
};

function localized(value: unknown, max: number): LocalizedString {
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const text = (locale: CmsLocale) => {
    const raw = source[locale];
    return typeof raw === "string" && raw.trim() ? raw.slice(0, max) : "";
  };
  const en = text("en");
  const out = { en } as LocalizedString;
  for (const locale of LOCALES) {
    if (locale !== "en") out[locale] = text(locale) || en;
  }
  return out;
}

function shopId(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const v = value.trim().slice(0, MAX_ID);
  return v || undefined;
}

function shopTarget(value: unknown): OboyaTerraShopTarget {
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const categoryId = shopId(source.categoryId);
  const subcategoryId = shopId(source.subcategoryId);
  return {
    ...(categoryId ? { categoryId } : {}),
    ...(subcategoryId ? { subcategoryId } : {}),
  };
}

const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/** Blank or missing locales fall back to the default for that locale. */
function fill(value: unknown, fallback: LocalizedString, max: number): LocalizedString {
  const source = obj(value);
  const out = {} as LocalizedString;
  for (const locale of LOCALES) {
    const raw = source[locale];
    out[locale] = typeof raw === "string" && raw.trim() ? raw.slice(0, max) : fallback[locale];
  }
  return out;
}

const EMPTY_LOC: LocalizedString = { "en": "", "pt-BR": "", "es": "", "zh-CN": "" };

function normalizeWhy(value: unknown): OboyaTerraSettings["why"] {
  const d = DEFAULT_OBOYA_TERRA_SETTINGS.why;
  const src = obj(value);
  const list = Array.isArray(src.items) ? src.items.slice(0, OBOYA_TERRA_MAX_WHY_ITEMS) : [];
  const seen = new Set<string>();
  // A blank locale falls back to the default item with the same id, then to the item's own English text.
  const fillItem = (value: unknown, def: LocalizedString | undefined, max: number): LocalizedString => {
    const own = fill(value, EMPTY_LOC, max);
    const out = {} as LocalizedString;
    for (const l of LOCALES) out[l] = own[l] || def?.[l] || own.en;
    return out;
  };
  const items: OboyaTerraWhyItem[] = [];
  list.forEach((raw, i) => {
    const r = obj(raw);
    const rawId = shopId(r.id);
    const def = rawId ? d.items.find((x) => x.id === rawId) : undefined;
    const title = fillItem(r.title, def?.title, MAX_SHORT);
    if (LOCALES.every((l) => !title[l].trim())) return;
    const base = rawId ?? `why-${i + 1}`;
    let id = base;
    for (let n = 2; seen.has(id); n++) id = `${base.slice(0, MAX_ID - 4)}-${n}`;
    seen.add(id);
    items.push({
      id,
      title,
      body: fillItem(r.body, def?.body, MAX_LONG),
      imageAlt: fillItem(r.imageAlt, def?.imageAlt, MAX_SHORT),
      image: sanitizeSiteImageUrl(r.image) || def?.image || WHY_IMAGE,
    });
  });
  return { title: fill(src.title, d.title, MAX_SHORT), items: items.length ? items : structuredClone(d.items) };
}

export function normalizeOboyaTerraSettings(raw: unknown): OboyaTerraSettings {
  const src = obj(raw);
  const d = DEFAULT_OBOYA_TERRA_SETTINGS;
  const updatedAt = typeof src.updatedAt === "string" ? src.updatedAt : "";
  const meta = obj(src.meta);
  const hero = obj(src.hero);
  const explore = obj(src.explore);
  const cta = obj(src.cta);
  const copy = {
    meta: {
      title: fill(meta.title, d.meta.title, MAX_SHORT),
      description: fill(meta.description, d.meta.description, MAX_LONG),
    },
    hero: {
      title: fill(hero.title, d.hero.title, MAX_SHORT),
      body: fill(hero.body, d.hero.body, MAX_LONG),
      image: sanitizeSiteImageUrl(hero.image) || d.hero.image,
    },
    explore: {
      title: fill(explore.title, d.explore.title, MAX_SHORT),
      cta: fill(explore.cta, d.explore.cta, MAX_SHORT),
    },
    why: normalizeWhy(src.why),
    cta: {
      title: fill(cta.title, d.cta.title, MAX_SHORT),
      body: fill(cta.body, d.cta.body, MAX_LONG),
      button: fill(cta.button, d.cta.button, MAX_SHORT),
      href: sanitizeCmsHref(cta.href, d.cta.href, MAX_HREF),
      image: sanitizeSiteImageUrl(cta.image) || d.cta.image,
    },
    related: {
      title: fill(obj(src.related).title, d.related.title, MAX_SHORT),
      caseStudyIds: relatedIds(obj(src.related).caseStudyIds),
      insightIds: relatedIds(obj(src.related).insightIds),
    },
  };
  if (!Array.isArray(src.blocks)) {
    return {
      ...copy,
      blocks: structuredClone(d.blocks),
      exploreShop: shopTarget(src.exploreShop),
      updatedAt,
    };
  }
  const seen = new Set<string>();
  const blocks: OboyaTerraBlock[] = [];
  for (const item of src.blocks.slice(0, MAX_BLOCKS)) {
    const b = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const base = shopId(b.id) ?? `block-${blocks.length + 1}`;
    let id = base;
    for (let n = 2; seen.has(id); n++) id = `${base.slice(0, MAX_ID - 4)}-${n}`;
    seen.add(id);
    blocks.push({
      id,
      title: localized(b.title, MAX_TITLE),
      description: localized(b.description, MAX_DESCRIPTION),
      image:
        sanitizeSiteImageUrl(b.image) ||
        SEEDS.find(([seedId]) => seedId === id || seedId === base)?.[3] ||
        SEEDS[0][3],
      shop: shopTarget(b.shop),
    });
  }
  return { ...copy, blocks, exploreShop: shopTarget(src.exploreShop), updatedAt };
}

/** Resolves the page copy to plain strings for one locale. */
export function localizeOboyaTerraPage(settings: OboyaTerraSettings, locale: string): OboyaTerraPageContent {
  const l: CmsLocale = (LOCALES as string[]).includes(locale) ? (locale as CmsLocale) : "en";
  const text = (v: LocalizedString) => v[l] || v.en;
  const s = settings;
  return {
    metaTitle: text(s.meta.title),
    metaDescription: text(s.meta.description),
    hero: { title: text(s.hero.title), body: text(s.hero.body), image: s.hero.image },
    explore: { title: text(s.explore.title), cta: text(s.explore.cta) },
    why: {
      title: text(s.why.title),
      items: s.why.items.map((i) => ({
        id: i.id,
        title: text(i.title),
        body: text(i.body),
        imageAlt: text(i.imageAlt),
        image: i.image,
      })),
    },
    cta: {
      title: text(s.cta.title),
      body: text(s.cta.body),
      button: text(s.cta.button),
      href: s.cta.href,
      image: s.cta.image,
    },
  };
}

/** "/shop" when empty; otherwise the same deep-link builder Solutions uses. */
export function oboyaTerraShopHref(target: OboyaTerraShopTarget): string {
  const categoryId = target?.categoryId?.trim();
  const subcategoryId = target?.subcategoryId?.trim();
  if (!categoryId && !subcategoryId) return "/shop";
  return buildShopHrefForSolution({
    categoryId: categoryId || null,
    subcategoryIds: subcategoryId ? [subcategoryId] : [],
  });
}

let cache: OboyaTerraSettings | null = null;

export function getOboyaTerraSettings(): OboyaTerraSettings {
  if (!cache) cache = normalizeOboyaTerraSettings(undefined);
  return cache;
}

export function replaceOboyaTerraSettingsCache(settings: OboyaTerraSettings) {
  cache = normalizeOboyaTerraSettings(settings);
}

export function saveOboyaTerraSettings(settings: OboyaTerraSettings): OboyaTerraSettings {
  const updated = { ...normalizeOboyaTerraSettings(settings), updatedAt: new Date().toISOString() };
  cache = updated;
  return updated;
}
