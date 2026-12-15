import { Footer } from "@/components/layouts/Footer";
import { Navbar } from "@/components/layouts/Navbar";
import { HomeIntroGate } from "@/components/layout/HomeIntroGate";
import { HomePageBackdrop } from "@/components/sections/HomePageBackdrop";
import { HomeCta } from "@/components/sections/HomeCta";
import { HomePageContent } from "@/components/sections/HomePageContent";
import { Partners } from "@/components/sections/Partners";
import { readHomepageSettings, readSiteHeader } from "@/lib/cms/readers";
import { pickLocalized } from "@/lib/cms/utils";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildOrganizationJsonLd, buildWebSiteJsonLd } from "@/lib/seo/jsonld";
import type { Metadata } from "next";
import { siteAlternates } from "@/lib/seo/alternates";
import { setRequestLocale } from "next-intl/server";

type Props = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const { meta } = await readHomepageSettings();

  return {
    title: {
      absolute: pickLocalized(meta.title, locale),
    },
    description: pickLocalized(meta.description, locale),
    alternates: siteAlternates(locale),
  };
}

export default async function Home({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [homepage, header] = await Promise.all([
    readHomepageSettings(),
    readSiteHeader(locale),
  ]);

  const waitForHero =
    homepage.sections.hero.enabled &&
    (homepage.hero.mediaType === "video"
      ? Boolean(homepage.hero.backgroundVideo)
      : Boolean(homepage.hero.backgroundImage));

  const heroAlt = pickLocalized(homepage.hero.title, locale)
    .replace(/\n/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/!$/, "");

  const animationsEnabled = homepage.animations?.enabled !== false;

  return (
    <HomeIntroGate waitForHero={waitForHero}>
      <JsonLd data={[buildOrganizationJsonLd(), buildWebSiteJsonLd(locale)]} />
      <Navbar header={header} transparent variant="minimal" />
      <main id="main">
        <HomePageBackdrop
          enabled={homepage.sections.hero.enabled}
          mediaType={homepage.hero.mediaType ?? "image"}
          imageSrc={homepage.hero.backgroundImage}
          videoSrc={homepage.hero.backgroundVideo}
          alt={heroAlt}
          afterBackdrop={
            <>
              <HomeCta
                title={pickLocalized(homepage.cta.title, locale)}
                description={pickLocalized(homepage.cta.description, locale)}
                buttonLabel={pickLocalized(homepage.cta.buttonLabel, locale)}
                href={homepage.cta.href}
                imageSrc={homepage.cta.image}
              />
              {homepage.sections.partners.enabled ? (
                <Partners
                  data={homepage.partners}
                  locale={locale}
                  animationsEnabled={animationsEnabled}
                />
              ) : null}
            </>
          }
        >
          <HomePageContent locale={locale} homepage={homepage} />
        </HomePageBackdrop>
      </main>
      <Footer />
    </HomeIntroGate>
  );
}
