import { homeCrumbLabel } from "@/lib/seo/home-label";
import type { Metadata } from "next";
import { siteAlternates } from "@/lib/seo/alternates";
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
import { readFaqs, readFaqsPage, readAboutPage, readContactPageSettings, readContactTeam, readLegalPage } from "@/lib/cms/readers";
import { resolveContactView } from "@/lib/cms/server/contact-page-view.server";
import { defaultSettings } from "@/lib/cms/repositories/about-page/defaults";
import { pickLocalized } from "@/lib/cms/utils";
import {
  DEFAULT_LEGAL_PAGE_SETTINGS,
  localizeLegalPage,
} from "@/lib/cms/repositories/legal-pages-repository";
import { routing } from "@/i18n/routing";
import { pickDescription, plainText } from "@/lib/seo/describe";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildBreadcrumbListJsonLd, buildFaqPageJsonLd } from "@/lib/seo/jsonld";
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
  let description = "";
  let fallbackBody = t.has(`${config.messageKey}.description`)
    ? t(`${config.messageKey}.description`)
    : "";
  const legalKind = getPageSlug(slug);
  if (legalKind === "terms" || legalKind === "privacy") {
    const doc = await readLegalPage(legalKind, locale);
    const base = localizeLegalPage(DEFAULT_LEGAL_PAGE_SETTINGS[legalKind], locale);
    if (doc.heroTitle && doc.heroTitle !== base.heroTitle) title = doc.heroTitle;
    if (doc.heroBody && doc.heroBody !== base.heroBody) description = doc.heroBody;
    fallbackBody = doc.heroBody || fallbackBody;
  }

  if (config.template === "about") {
    const { settings } = await readAboutPage();
    const base = defaultSettings().meta;
    const cmsTitle = pickLocalized(settings.meta.title, locale);
    const cmsDesc = pickLocalized(settings.meta.description, locale);
    if (cmsTitle && cmsTitle !== pickLocalized(base.title, locale)) title = cmsTitle;
    if (cmsDesc && cmsDesc !== pickLocalized(base.description, locale)) description = cmsDesc;
    fallbackBody = (settings.hero.body ? pickLocalized(settings.hero.body, locale) : "") || fallbackBody;
  }

  if (config.template === "contact") {
    const { text } = resolveContactView(await readContactPageSettings(), locale);
    title = text.metaTitle;
    description = text.metaDescription;
    fallbackBody = text.heroDescription || text.introBody;
  }

  if (config.template === "faqs") {
    const answers = (await readFaqs())
      .slice(0, 3)
      .map((f) => plainText(pickLocalized(f.answer, locale)))
      .filter(Boolean)
      .join(" ");
    fallbackBody = answers || pickLocalized((await readFaqsPage()).heroSubtitle, locale) || fallbackBody;
  }

  description = pickDescription(description, title, fallbackBody, `${title} | ${siteConfig.name}`);

  return {
    title,
    description,
    alternates: siteAlternates(locale, slug.join("/")),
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
  const t = await getTranslations({ locale, namespace: "pages" });
  const crumbItems = [
    { name: await homeCrumbLabel(locale), path: `/${locale}` },
    { name: t(`${config.messageKey}.title`), path: `/${locale}/${slug.join("/")}` },
  ];
  const crumbs = buildBreadcrumbListJsonLd(crumbItems);

  if (config.template === "about") {
    return (
      <SiteLayout breadcrumbs={crumbItems}>
        <JsonLd data={crumbs} />
        <AboutPageContent locale={locale} />
      </SiteLayout>
    );
  }

  if (config.template === "contact") {
    return (
      <SiteLayout breadcrumbs={crumbItems}>
        <JsonLd data={crumbs} />
        <ContactPageContent
          team={await readContactTeam()}
          view={resolveContactView(await readContactPageSettings(), locale)}
        />
      </SiteLayout>
    );
  }

  if (config.template === "faqs") {
    return (
      <SiteLayout breadcrumbs={crumbItems}>
        <JsonLd
          data={[
            crumbs,
            buildFaqPageJsonLd(
              (await readFaqs()).map((f) => ({
                question: pickLocalized(f.question, locale),
                answer: plainText(pickLocalized(f.answer, locale)),
              })),
            ),
          ]}
        />
        <FaqsPageContent locale={locale} />
      </SiteLayout>
    );
  }

  return (
    <SiteLayout breadcrumbs={crumbItems}>
      <JsonLd data={crumbs} />
      <LegalPageContent
        kind={pageSlug === "privacy" ? "privacy" : "terms"}
        locale={locale}
      />
    </SiteLayout>
  );
}
