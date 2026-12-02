import type { CmsLocale, LocalizedString } from "@/lib/cms/types";

export const CASE_STUDIES_PAGE_TEXT_KEYS = [
  "heroTitle",
  "heroBody",
  "introTitle",
  "introBody",
  "emptyState",
  "findOutMore",
  "resultLabel",
  "factClient",
  "factCountry",
  "factIndustry",
  "metaTitle",
  "metaDescription",
] as const;

export type CaseStudiesPageTextKey = (typeof CASE_STUDIES_PAGE_TEXT_KEYS)[number];

/** introTitle uses a newline where the design breaks the heading (was `<br>` in messages). */
export type CaseStudiesPageSettings = Record<CaseStudiesPageTextKey, LocalizedString> & {
  updatedAt: string;
};

const LOCALES: CmsLocale[] = ["en", "pt-BR", "es", "zh-CN"];

export const CASE_STUDIES_PAGE_DEFAULT_TEXT = {
  "heroTitle": {
    "en": "Real Challenges. Measurable Results.",
    "pt-BR": "Desafios reais. Resultados mensuráveis.",
    "es": "Retos reales. Resultados medibles.",
    "zh-CN": "真实挑战。可衡量的成果。"
  },
  "heroBody": {
    "en": "Discover how growers, exporters, distributors, and retailers have partnered with Oboya Horticulture to improve efficiency, strengthen supply chains, and achieve meaningful business outcomes.",
    "pt-BR": "Descubra como produtores, exportadores, distribuidores e varejistas se associaram à Oboya Horticulture para melhorar a eficiência, fortalecer as cadeias de suprimento e alcançar resultados de negócio relevantes.",
    "es": "Descubra cómo productores, exportadores, distribuidores y retailers se han asociado con Oboya Horticulture para mejorar la eficiencia, fortalecer las cadenas de suministro y lograr resultados de negocio significativos.",
    "zh-CN": "了解种植者、出口商、分销商与零售商如何与 Oboya Horticulture 合作，提升效率、强化供应链，并实现切实的业务成果。"
  },
  "introTitle": {
    "en": "Every Operation has\nits own Challenges",
    "pt-BR": "Cada operação tem\nseus próprios desafios",
    "es": "Cada operación tiene\nsus propios retos",
    "zh-CN": "每项运营都有\n其独特挑战"
  },
  "introBody": {
    "en": "Our role is to help clients find practical solutions that deliver measurable results. Discover how businesses across the horticultural industry are using Oboya Horticulture solutions to improve operations, strengthen supply chains, and create value.",
    "pt-BR": "Nosso papel é ajudar os clientes a encontrar soluções práticas que entreguem resultados mensuráveis. Descubra como empresas de todo o setor hortícola usam as soluções da Oboya Horticulture para melhorar operações, fortalecer cadeias de suprimento e gerar valor.",
    "es": "Nuestro papel es ayudar a los clientes a encontrar soluciones prácticas que ofrezcan resultados medibles. Descubra cómo empresas de todo el sector hortícola utilizan las soluciones de Oboya Horticulture para mejorar sus operaciones, fortalecer las cadenas de suministro y crear valor.",
    "zh-CN": "我们的职责是帮助客户找到切实可行、能带来可衡量成果的解决方案。了解园艺行业的各类企业如何借助 Oboya Horticulture 的解决方案改善运营、强化供应链并创造价值。"
  },
  "emptyState": {
    "en": "Case studies are coming soon.",
    "pt-BR": "Case studies em breve.",
    "es": "Los casos de estudio estarán disponibles pronto.",
    "zh-CN": "案例研究即将上线。"
  },
  "findOutMore": {
    "en": "Find out more",
    "pt-BR": "Saiba mais",
    "es": "Saber más",
    "zh-CN": "了解更多"
  },
  "resultLabel": {
    "en": "Results",
    "pt-BR": "Resultados",
    "es": "Resultados",
    "zh-CN": "成果"
  },
  "factClient": {
    "en": "Client",
    "pt-BR": "Cliente",
    "es": "Cliente",
    "zh-CN": "客户"
  },
  "factCountry": {
    "en": "Country",
    "pt-BR": "País",
    "es": "País",
    "zh-CN": "国家"
  },
  "factIndustry": {
    "en": "Industry",
    "pt-BR": "Indústria",
    "es": "Industria",
    "zh-CN": "行业"
  },
  "metaTitle": {
    "en": "Case Studies",
    "pt-BR": "Cases",
    "es": "Casos de éxito",
    "zh-CN": "案例研究"
  },
  "metaDescription": {
    "en": "Partnerships across South Africa, Colombia, and Ecuador — from pot plant wrapping automation and integrated post-harvest logistics to RFID and AGV pilots and inclusive bouquet equipment.",
    "pt-BR": "Parcerias na África do Sul, Colômbia e Equador — da automação de embalagem de vasos à logística pós-colheita integrada, pilotos RFID e AGV e equipamentos inclusivos para bouquets.",
    "es": "Alianzas en Sudáfrica, Colombia y Ecuador — desde la automatización de envoltura de macetas y logística poscosecha integrada hasta pilotos RFID y AGV y equipos inclusivos para ramos.",
    "zh-CN": "南非、哥伦比亚和厄瓜多尔的合作伙伴关系——涵盖盆栽自动包装、集成采后物流、RFID 与 AGV 试点以及包容性花束设备。"
  }
} satisfies Record<CaseStudiesPageTextKey, LocalizedString>;

const defaultSettings = (): CaseStudiesPageSettings => normalizeCaseStudiesPageSettings({});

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
export function normalizeCaseStudiesPageSettings(input: unknown): CaseStudiesPageSettings {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out = {} as CaseStudiesPageSettings;
  for (const key of CASE_STUDIES_PAGE_TEXT_KEYS) {
    out[key] = normalizeLocalized(raw[key], CASE_STUDIES_PAGE_DEFAULT_TEXT[key]);
  }
  out.updatedAt = validUpdatedAt(raw.updatedAt);
  return out;
}

let cache: CaseStudiesPageSettings | null = null;

export function getCaseStudiesPageSettings(): CaseStudiesPageSettings {
  if (!cache) cache = defaultSettings();
  return cache;
}

export function replaceCaseStudiesPageSettingsCache(settings: CaseStudiesPageSettings) {
  cache = normalizeCaseStudiesPageSettings(settings);
}

export function saveCaseStudiesPageSettings(settings: CaseStudiesPageSettings): CaseStudiesPageSettings {
  const updated = { ...normalizeCaseStudiesPageSettings(settings), updatedAt: new Date().toISOString() };
  cache = updated;
  return updated;
}

function validUpdatedAt(value: unknown): string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value))
    ? value.slice(0, 40)
    : new Date().toISOString();
}
