import type { AboutOrderableSectionId, AboutPageSettings } from "@/lib/cms/repositories/about-page/types";
import { loc } from "@/lib/cms/repositories/about-page/locale";
import { defaultIntro } from "@/lib/cms/repositories/about-page/defaults-intro";
import { defaultImpact } from "@/lib/cms/repositories/about-page/defaults-impact";
import { defaultPeople } from "@/lib/cms/repositories/about-page/defaults-people";
import { defaultCallout } from "@/lib/cms/repositories/about-page/defaults-callout";
import { defaultCulture } from "@/lib/cms/repositories/about-page/defaults-culture";
import {
  defaultHonors,
  defaultMission,
  defaultValues,
  defaultVision,
} from "@/lib/cms/repositories/about-page/defaults-mission";

export const DEFAULT_SECTION_ORDER: AboutOrderableSectionId[] = [
  "institutionalImage",
  "callout",
  "culture",
  "impact",
  "presence",
  "mission",
  "vision",
  "values",
];

export function defaultLabels(): AboutPageSettings["labels"] {
  return {
    cultureCtaLabel: loc("Learn More", "Saiba Mais", "Saber Más", "了解更多"),
    cultureCtaHref: "/solutions",
    impactPendingValue: "XX",
    impactPendingAria: loc(
      "{label}: data pending",
      "{label}: dados pendentes",
      "{label}: datos pendientes",
      "{label}：数据待定"
    ),
  };
}

export function defaultSettings(): AboutPageSettings {
  return {
    ...defaultIntro(),
    impact: defaultImpact(),
    people: defaultPeople(),
    callout: defaultCallout(),
    culture: defaultCulture(),
    mission: defaultMission(),
    vision: defaultVision(),
    values: defaultValues(),
    honors: defaultHonors(),
    sectionOrder: [...DEFAULT_SECTION_ORDER],
    labels: defaultLabels(),
    updatedAt: new Date().toISOString(),
  };
}
