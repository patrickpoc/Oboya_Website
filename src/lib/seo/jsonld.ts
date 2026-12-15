import { siteConfig } from "@/constants/site";

/** Safe for `<script type="application/ld+json">`: escapes `<` (and U+2028/9). */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function absoluteUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${siteConfig.url}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
}

const CTX = "https://schema.org";

export function buildOrganizationJsonLd() {
  return {
    "@context": CTX,
    "@type": "Organization",
    "@id": `${siteConfig.url}/#organization`,
    name: siteConfig.name,
    url: siteConfig.url,
    logo: absoluteUrl("/assets/logo.svg"),
    sameAs: Object.values(siteConfig.social),
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "sales",
      email: siteConfig.company.email,
      telephone: siteConfig.company.phone,
    },
  };
}

export function buildWebSiteJsonLd(locale: string) {
  return {
    "@context": CTX,
    "@type": "WebSite",
    "@id": `${siteConfig.url}/#website`,
    name: siteConfig.name,
    url: absoluteUrl(`/${locale}`),
    inLanguage: locale,
    publisher: { "@id": `${siteConfig.url}/#organization` },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${siteConfig.url}/${locale}/shop?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export function buildBreadcrumbListJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": CTX,
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function buildArticleJsonLd(opts: {
  type?: "Article" | "BlogPosting" | "NewsArticle";
  headline: string;
  description?: string;
  path: string;
  image?: string;
  datePublished?: string;
  dateModified?: string;
  locale: string;
  about?: string;
}) {
  return {
    "@context": CTX,
    "@type": opts.type ?? "Article",
    headline: opts.headline.slice(0, 110),
    ...(opts.description ? { description: opts.description } : {}),
    ...(opts.image ? { image: [absoluteUrl(opts.image)] } : {}),
    ...(opts.datePublished ? { datePublished: opts.datePublished } : {}),
    ...((opts.dateModified ?? opts.datePublished)
      ? { dateModified: opts.dateModified ?? opts.datePublished }
      : {}),
    inLanguage: opts.locale,
    mainEntityOfPage: { "@type": "WebPage", "@id": absoluteUrl(opts.path) },
    author: { "@type": "Organization", name: siteConfig.name, url: siteConfig.url },
    publisher: {
      "@type": "Organization",
      "@id": `${siteConfig.url}/#organization`,
      name: siteConfig.name,
      logo: { "@type": "ImageObject", url: absoluteUrl("/assets/logo.svg") },
    },
    ...(opts.about ? { about: { "@type": "Organization", name: opts.about } } : {}),
  };
}

export function buildItemListJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": CTX,
    "@type": "ItemList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: absoluteUrl(item.path),
      name: item.name,
    })),
  };
}

export function buildFaqPageJsonLd(items: { question: string; answer: string }[]) {
  return {
    "@context": CTX,
    "@type": "FAQPage",
    mainEntity: items
      .filter((i) => i.question && i.answer)
      .map((i) => ({
        "@type": "Question",
        name: i.question,
        acceptedAnswer: { "@type": "Answer", text: i.answer },
      })),
  };
}

