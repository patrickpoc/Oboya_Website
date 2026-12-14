import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { AboutPageContent } from "@/components/about/AboutPageContent";
import { ContactPageContent } from "@/components/contact/ContactPageContent";
import { FaqsPageContent } from "@/components/faqs/FaqsPageContent";
import { LegalPageContent } from "@/components/legal/LegalPageContent";
import {
  getAllPageSlugs,
  getPageConfig,
  getPageSlug,
} from "@/constants/pages";
import { readAboutPage, readContactPageSettings, readContactTeam, readLegalPage } from "@/lib/cms/readers";
import { resolveContactView } from "@/lib/cms/server/contact-page-view.server";
import { defaultSettings } from "@/lib/cms/repositories/about-page/defaults";
import { pickLocalized } from "@/lib/cms/utils";
import {
  DEFAULT_LEGAL_PAGE_SETTINGS,
  localizeLegalPage,
} from "@/lib/cms/repositories/legal-pages-repository";
import { routing } from "@/i18n/routing";
import { siteConfig } from "@/constants/site";

interface PageProps {
  params: Promise<{ locale: string; slug: string[] }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.flatMap((locale) =>
    getAllPageSlugs().map((slug) => ({ locale, slug }))
  );
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale, slug } = await params;
  const config = getPageConfig(slug);

  if (!config) {
    notFound();
  }

  const t = await getTranslations({ locale, namespace: "pages" });
  let title = t(`${config.messageKey}.title`);
  let description = `${title} | ${siteConfig.name}`;
  const legalKind = getPageSlug(slug);
  if (legalKind === "terms" || legalKind === "privacy") {
    const doc = await readLegalPage(legalKind, locale);
    const base = localizeLegalPage(DEFAULT_LEGAL_PAGE_SETTINGS[legalKind], locale);
    if (doc.heroTitle && doc.heroTitle !== base.heroTitle) title = doc.heroTitle;
    if (doc.heroBody && doc.heroBody !== base.heroBody) description = doc.heroBody;
  }

  if (config.template === "about") {
    const { settings } = await readAboutPage();
    const base = defaultSettings().meta;
    const cmsTitle = pickLocalized(settings.meta.title, locale);
    const cmsDesc = pickLocalized(settings.meta.description, locale);
    if (cmsTitle && cmsTitle !== pickLocalized(base.title, locale)) title = cmsTitle;
    if (cmsDesc && cmsDesc !== pickLocalized(base.description, locale)) description = cmsDesc;
  }

  if (config.template === "contact") {
    const { text } = resolveContactView(await readContactPageSettings(), locale);
    title = text.metaTitle;
    description = text.metaDescription;
  }

  return {
    title,
    description,
    alternates: {
      languages: Object.fromEntries(
        routing.locales.map((loc) => [loc, `/${loc}/${slug.join("/")}`])
      ),
    },
  };
}

export default async function InnerPage({ params }: PageProps) {
  const { locale, slug } = await params;
  setRequestLocale(locale);

  const config = getPageConfig(slug);

  if (!config) {
    notFound();
  }

  const pageSlug = getPageSlug(slug);

  if (config.template === "about") {
    return (
      <SiteLayout>
        <AboutPageContent locale={locale} />
      </SiteLayout>
    );
  }

  if (config.template === "contact") {
    return (
      <SiteLayout>
        <ContactPageContent
          team={await readContactTeam()}
          view={resolveContactView(await readContactPageSettings(), locale)}
        />
      </SiteLayout>
    );
  }

  if (config.template === "faqs") {
    return (
      <SiteLayout>
        <FaqsPageContent locale={locale} />
      </SiteLayout>
    );
  }

  return (
    <SiteLayout>
      <LegalPageContent
        kind={pageSlug === "privacy" ? "privacy" : "terms"}
        locale={locale}
      />
    </SiteLayout>
  );
}
