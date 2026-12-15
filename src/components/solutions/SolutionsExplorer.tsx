"use client";

import { BODY_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import Image from "next/image";
import { useEffect, useMemo, useState, useTransition } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { CircleCheck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Container } from "@/components/ui/container";
import { fadeInUp, staggerContainer } from "@/lib/animations";
import { pickLocalized } from "@/lib/cms/utils";
import {
  resolveBannerImage,
  type SolutionsPageBanner,
  type SolutionsPageCrop,
  type SolutionsPageSettings,
} from "@/lib/cms/repositories/solutions-page-repository";
import { cropFilterFromAreaParam } from "@/lib/solutions/solutions-data";
import type { SolutionsCropFilterId } from "@/lib/solutions/types";
import {
  buildShopHrefForSolution,
  mergeShopFilterTargets,
} from "@/lib/solutions/solutions-shop-linking";
import {
  RelatedContentSection,
  type RelatedContentItem,
} from "@/components/solutions/RelatedContentSection";
import { cn } from "@/lib/utils";

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-oboya-green/60 focus-visible:ring-offset-2";

interface SolutionsExplorerProps {
  settings: SolutionsPageSettings;
  /** Per crop filter id: featured case studies, then related blog/news posts. */
  relatedByFilter: Record<string, RelatedContentItem[]>;
  labels: { relatedTitle: string; headingAll: string; challengesTitle: string };
}

export function SolutionsExplorer({
  settings,
  relatedByFilter,
  labels,
}: SolutionsExplorerProps) {
  const t = useTranslations("solutionsPage.explorer");
  const locale = useLocale();
  const reduceMotion = useReducedMotion();
  const [, startTransition] = useTransition();
  const crops = settings.crops;
  const banners = settings.banners;

  const [activeFilter, setActiveFilter] =
    useState<SolutionsCropFilterId>("all");

  useEffect(() => {
    const mapped = cropFilterFromAreaParam(
      new URLSearchParams(window.location.search).get("area")
    );
    if (mapped == null) return;
    startTransition(() => setActiveFilter(mapped));
  }, [startTransition]);

  // Back/forward restores the filter from ?area=.
  useEffect(() => {
    const onPop = () =>
      setActiveFilter(
        cropFilterFromAreaParam(
          new URLSearchParams(window.location.search).get("area")
        ) ?? "all"
      );
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const selectFilter = (id: SolutionsCropFilterId) => {
    startTransition(() => setActiveFilter(id));
    const url = new URL(window.location.href);
    if (id === "all") url.searchParams.delete("area");
    else url.searchParams.set("area", id);
    window.history.pushState(null, "", url);
  };

  const activeCrop: SolutionsPageCrop | undefined = useMemo(
    () => crops.find((crop) => crop.id === activeFilter) ?? crops[0],
    [activeFilter, crops]
  );

  const heading =
    activeFilter === "all"
      ? labels.headingAll
      : t("headingFor", {
          sector: pickLocalized(activeCrop?.sectorTitle ?? { en: "" }, locale),
        });

  const description = pickLocalized(
    activeCrop?.description ?? { en: "" },
    locale
  );

  const challenges =
    activeFilter === "all"
      ? []
      : (activeCrop?.challenges ?? [])
          .map((c) => pickLocalized(c, locale))
          .filter(Boolean);

  const relatedItems = relatedByFilter[activeCrop?.id ?? activeFilter] ?? [];

  return (
    <>
    <section
      id="solutions-explorer"
      aria-labelledby="solutions-explorer-heading"
      className="bg-white py-[var(--section-y-sm)]"
    >
      <Container>
        <nav
          aria-label={t("navLabel")}
          className="flex flex-wrap gap-2"
        >
          {crops.map((filter) => {
            const isActive = filter.id === activeFilter;
            return (
              <button
                key={filter.id}
                type="button"
                onClick={() => selectFilter(filter.id as SolutionsCropFilterId)}
                aria-pressed={isActive}
                className={cn(
                  "rounded-full px-3.5 py-1.5 font-body text-[0.8125rem] font-medium transition-colors md:text-sm",
                  focusRing,
                  isActive
                    ? "bg-oboya-green text-oboya-blue-dark"
                    : "bg-oboya-soft-white text-oboya-blue hover:bg-oboya-green/20 hover:text-oboya-blue-dark"
                )}
              >
                {pickLocalized(filter.label, locale)}
              </button>
            );
          })}
        </nav>

        <motion.div
          key={activeFilter}
          initial={reduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.3 }}
          className="mt-6 grid gap-4 md:mt-7 md:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] md:items-end md:gap-8 lg:gap-12"
        >
          <h2
            id="solutions-explorer-heading"
            className={cn(TITLE_CLASS, "text-oboya-blue-dark text-balance")}
          >
            {heading}
          </h2>
          {/* No sector description under "All Crops". */}
          {activeFilter !== "all" && description ? (
            <p className={`${BODY_CLASS} max-w-lg text-oboya-blue-dark md:justify-self-end`}>
              {description}
            </p>
          ) : null}
        </motion.div>

        {challenges.length > 0 ? (
          <motion.div
            key={`challenges-${activeFilter}`}
            initial={reduceMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.3 }}
            className="mt-10"
          >
            <h2 className="font-body text-sm font-semibold text-oboya-blue md:text-base">
              {labels.challengesTitle}
            </h2>
            <div className="mt-3 h-px w-full bg-oboya-green/50 md:mt-4" />
            <ul className="mt-6 grid gap-x-10 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
              {challenges.map((text) => (
                <li key={text} className="flex items-start gap-2.5">
                  <CircleCheck
                    aria-hidden="true"
                    size={20}
                    strokeWidth={1.5}
                    className="mt-0.5 shrink-0 text-oboya-blue"
                  />
                  <span className="font-body text-[0.9375rem] leading-snug text-oboya-blue-dark">
                    {text}
                  </span>
                </li>
              ))}
            </ul>
          </motion.div>
        ) : null}

        <motion.div
          key={`grid-${activeFilter}`}
          initial={reduceMotion ? false : "hidden"}
          animate={reduceMotion ? undefined : "visible"}
          variants={reduceMotion ? undefined : staggerContainer}
          className="mt-10 grid gap-x-4 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 xl:gap-x-5 xl:gap-y-8"
        >
          {banners.map((card: SolutionsPageBanner) => {
            const href = buildShopHrefForSolution(
              mergeShopFilterTargets(activeCrop?.shop, card.shop)
            );

            return (
              <motion.article key={card.id} variants={fadeInUp}>
                <Link
                  href={href}
                  className={cn(
                    "group block rounded-sm transition-opacity",
                    focusRing
                  )}
                >
                  <div className="relative aspect-[5/4] overflow-hidden bg-oboya-soft-white sm:aspect-[4/3]">
                    <Image
                      src={resolveBannerImage(card, activeFilter)}
                      alt={pickLocalized(card.title, locale)}
                      fill
                      className={cn(
                        "object-cover",
                        !reduceMotion &&
                          "motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-out motion-safe:group-hover:scale-[1.04]"
                      )}
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, (max-width: 1280px) 33vw, 25vw"
                    />
                  </div>
                  <h2 className="mt-2.5 font-display text-[0.975rem] font-semibold leading-snug text-oboya-blue-dark md:mt-3 md:text-[1.05rem]">
                    {pickLocalized(card.title, locale)}
                  </h2>
                  {(() => {
                    const tags = (card.tags ?? [])
                      .map((tag) => pickLocalized(tag, locale).trim())
                      .filter(Boolean);
                    return tags.length ? (
                      <p className="mt-1 font-body text-xs text-oboya-blue-dark">
                        {tags.join(" · ")}
                      </p>
                    ) : null;
                  })()}
                </Link>
              </motion.article>
            );
          })}
        </motion.div>
      </Container>
    </section>
    <RelatedContentSection key={activeFilter} title={labels.relatedTitle} items={relatedItems} />
    </>
  );
}
