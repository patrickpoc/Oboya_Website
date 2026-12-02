"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { RegionFilter, useRegionFilter } from "@/components/blog/RegionFilter";
import { CaseStudyContentBlock } from "@/components/case-studies/CaseStudyContentBlock";
import { matchesRegion } from "@/lib/regions";
import type { RegionSelection } from "@/lib/regions";

type BlockProps = Omit<React.ComponentProps<typeof CaseStudyContentBlock>, "imagePosition">;

interface CaseStudiesListProps {
  items: { id: string; regions?: RegionSelection; block: BlockProps }[];
  locale: string;
  emptyText: string;
}

export function CaseStudiesList({ items, locale, emptyText }: CaseStudiesListProps) {
  const t = useTranslations("caseStudies");
  const { available, region, selectRegion } = useRegionFilter(items);
  const visible = useMemo(() => items.filter((i) => matchesRegion(i, region)), [items, region]);

  return (
    <>
      <RegionFilter
        available={available}
        value={region}
        onChange={selectRegion}
        locale={locale}
        label={t("regionLabel")}
        allLabel={t("regionAll")}
        className="mx-auto lg:w-[90%]"
      />
      {visible.length === 0 ? (
        <p className="font-body text-base text-oboya-blue-dark/55">{emptyText}</p>
      ) : (
        <div className="mx-auto flex w-full min-w-0 flex-col gap-[clamp(2.25rem,5vw,3.75rem)] lg:w-[90%]">
          {visible.map((item, index) => (
            <CaseStudyContentBlock
              key={item.id}
              {...item.block}
              imagePosition={index % 2 === 0 ? "left" : "right"}
            />
          ))}
        </div>
      )}
    </>
  );
}
