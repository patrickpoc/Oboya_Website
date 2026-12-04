import { LEAD_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { Fragment, type ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { readAboutPage, readHomepageSettings } from "@/lib/cms/readers";
import { pickLocalized } from "@/lib/cms/utils";
import { AboutInstitutionalImage } from "@/components/about/AboutInstitutionalImage";
import { AboutImpact } from "@/components/about/AboutImpact";
import { AboutCallout } from "@/components/about/AboutCallout";
import { AboutCorporateCulture } from "@/components/about/AboutCorporateCulture";
import { AboutMission } from "@/components/about/AboutMission";
import { AboutVision } from "@/components/about/AboutVision";
import { AboutValues } from "@/components/about/AboutValues";
import { GlobalPresence } from "@/components/sections/GlobalPresence";
import type { AboutOrderableSectionId } from "@/lib/cms/repositories/about-page-repository";
import type { Locale } from "@/i18n/routing";
import { resolveMapLocationsForLocale } from "@/lib/map-locations";
import { readMapLocations } from "@/lib/map-locations.server";

interface AboutPageContentProps {
  locale: string;
}

export async function AboutPageContent({ locale }: AboutPageContentProps) {
  const [{ settings: about, order }, mapData, homepage, tPresence] =
    await Promise.all([
      readAboutPage(),
      readMapLocations(),
      readHomepageSettings(),
      getTranslations({ locale, namespace: "globalPresence" }),
    ]);

  const mapLocations = resolveMapLocationsForLocale(
    mapData.locations,
    locale as Locale,
  );

  const heroBody = about.hero.body
    ? pickLocalized(about.hero.body, locale).trim()
    : "";

  const blocks: Record<AboutOrderableSectionId, ReactNode> = {
    institutionalImage: (
      <AboutInstitutionalImage
        data={about.institutionalImage}
        locale={locale}
      />
    ),
    callout: <AboutCallout data={about.callout} locale={locale} />,
    culture: (
      <AboutCorporateCulture
        data={about.culture}
        labels={about.labels}
        locale={locale}
      />
    ),
    impact: (
      <AboutImpact data={about.impact} labels={about.labels} locale={locale} />
    ),
    presence: (
      <GlobalPresence
        locations={mapLocations}
        connections={mapData.connections}
        mapAlt={tPresence("mapAlt")}
        showConnections={homepage.globalPresence.showConnections !== false}
        showPinDots={mapData.showPinDots === true}
        flagSize={mapData.flagSize}
        title={pickLocalized(homepage.globalPresence.title, locale)}
      />
    ),
    mission: <AboutMission data={about.mission} locale={locale} />,
    vision: <AboutVision data={about.vision} locale={locale} />,
    values: <AboutValues data={about.values} locale={locale} />,
  };

  return (
    <>
      {/* Intro above the hero image: title left, body right (stacked on mobile). */}
      {/* Same structure as the "More Than a Supplier" callout (AboutCallout). */}
      {about.sections.hero.enabled === false && (
        <h1 className="sr-only">{pickLocalized(about.hero.title, locale)}</h1>
      )}
      {about.sections.hero.enabled !== false && (
        <section className="bg-white">
          <div className="mx-auto grid w-full max-w-[var(--container-max)] gap-6 px-[var(--container-padding)] pt-[clamp(4rem,9vw,7rem)] pb-[clamp(1rem,3vw,2rem)] lg:grid-cols-12 lg:gap-12">
            <h1 className={cn(TITLE_CLASS, "text-oboya-blue-dark text-balance lg:col-span-5")}>
              {pickLocalized(about.hero.title, locale)}
            </h1>
            {heroBody ? (
              <div className={cn(LEAD_CLASS, "text-oboya-blue-dark text-pretty lg:col-span-7 lg:col-start-6")}>
                <p>{heroBody}</p>
              </div>
            ) : null}
          </div>
        </section>
      )}

      {order.map((id) => (
        <Fragment key={id}>{blocks[id]}</Fragment>
      ))}
    </>
  );
}
