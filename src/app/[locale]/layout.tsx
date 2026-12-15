import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { fontVariables } from "@/lib/fonts";
import { routing } from "@/i18n/routing";
import { siteConfig } from "@/constants/site";
import { cn } from "@/lib/utils";
import { AppProviders } from "@/components/providers/AppProviders";
import { ConditionalAnalytics } from "@/components/privacy/ConditionalAnalytics";
import { ChineseFonts } from "@/components/layout/ChineseFonts";
import { CookieConsentBanner } from "@/components/privacy/CookieConsentBanner";
import { COOKIE_CONSENT_PREPAINT_SCRIPT } from "@/lib/privacy/cookie-consent";
import "../globals.css";

/**
 * Safety ISR fallback (seconds); CMS writes bust pages on demand via cache
 * tags / revalidatePath, so this only bounds staleness if a write path forgets.
 * Must be a literal — Next cannot statically analyze imported segment configs.
 * Keep in sync with SITE_REVALIDATE_SECONDS in src/lib/cms/revalidate-site.ts.
 */
export const revalidate = 86400;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

/** Namespaces read only by Server Components (verified: no client useTranslations). */
const SERVER_ONLY_NAMESPACES = new Set([
  "admin",
  "emails",
  "metadata",
  "aboutPage",
  "aboutV2",
  "legalPage",
  "companyOverview",
  "innovationPage",
  "homeCta",
]);

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: siteConfig.name,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  icons: {
    // Stable URLs (no cache-bust query). Prefer ≥48px PNG for Google SERP.
    icon: [
      { url: "/favicon-96x96.png", type: "image/png", sizes: "96x96" },
      { url: "/favicon-48x48.png", type: "image/png", sizes: "48x48" },
      { url: "/icon.png", type: "image/png", sizes: "192x192" },
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "48x48" },
    ],
    shortcut: "/favicon.ico",
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  manifest: "/site.webmanifest",
  openGraph: {
    type: "website",
    siteName: siteConfig.name,
    images: [
      {
        url: "/assets/homepage/hero-vineyard.jpg",
        width: 1024,
        height: 640,
        alt: siteConfig.name,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    images: ["/assets/homepage/hero-vineyard.jpg"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#01203f",
};

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!routing.locales.includes(locale as (typeof routing.locales)[number])) {
    notFound();
  }

  setRequestLocale(locale);
  const tCommon = await getTranslations("common");
  // `admin` (~half of each locale file) is served by AdminLocaleContext under
  // /admin; public client components never read it.
  const all = (await getMessages()) as Record<string, unknown>;
  const messages = Object.fromEntries(
    Object.entries(all).filter(([ns]) => !SERVER_ONLY_NAMESPACES.has(ns)),
  );

  return (
    <html
      lang={locale}
      className={cn(
        fontVariables,
        "h-full scroll-smooth"
      )}
    >
      <body
        className={cn(
          "min-h-full flex flex-col font-body antialiased",
          locale === "zh-CN" && "font-chinese"
        )}
      >
        <script dangerouslySetInnerHTML={{ __html: COOKIE_CONSENT_PREPAINT_SCRIPT }} />
        {locale === "zh-CN" ? <ChineseFonts /> : null}
        <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
          <AppProviders>
            <a
              href="#main"
              className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[300] focus:rounded-full focus:bg-oboya-blue-dark focus:px-5 focus:py-3 focus:text-sm focus:font-semibold focus:text-white"
            >
              {tCommon("skipToContent")}
            </a>
            {children}
            <CookieConsentBanner />
          </AppProviders>
        </NextIntlClientProvider>
        <ConditionalAnalytics />
      </body>
    </html>
  );
}
