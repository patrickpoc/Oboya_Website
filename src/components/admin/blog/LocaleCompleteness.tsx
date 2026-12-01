"use client";

import { useTranslations } from "next-intl";
import { StatusPill, type PillTone } from "@/components/admin/common";
import { CMS_LOCALES, findIdenticalLocales } from "@/lib/cms/news-external";
import type { CmsLocale, LocalizedString } from "@/lib/cms/types";

type State = "filled" | "empty" | "identical";
const TONE: Record<State, PillTone> = { filled: "success", empty: "muted", identical: "warning" };

export function titleLocaleStates(title: LocalizedString): Record<CmsLocale, State> {
  const identical = new Set(findIdenticalLocales(title));
  return Object.fromEntries(
    CMS_LOCALES.map((l) => [l, !title[l]?.trim() ? "empty" : identical.has(l) ? "identical" : "filled"])
  ) as Record<CmsLocale, State>;
}

/** Per-language title status (filled / empty / same as another language). */
export function LocaleCompleteness({ title }: { title: LocalizedString }) {
  const t = useTranslations("admin.blog.postEditor.translations");
  const states = titleLocaleStates(title);
  const missing = CMS_LOCALES.filter((l) => states[l] === "empty");
  return (
    <div className="space-y-1.5" aria-live="polite">
      <div className="flex flex-wrap items-center gap-1.5">
        {CMS_LOCALES.map((l) => (
          <StatusPill key={l} tone={TONE[states[l]]} size="xs" title={t(`state.${states[l]}`)}>
            {l} · {t(`state.${states[l]}`)}
          </StatusPill>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {missing.length === 0 ? t("complete") : t("missing", { locales: missing.join(", ") })}
      </p>
    </div>
  );
}
