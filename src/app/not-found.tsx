import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { AppProviders } from "@/components/providers/AppProviders";
import { Container } from "@/components/ui/container";
import { NotFoundPage } from "@/components/ui/not-found-page";
import { routing } from "@/i18n/routing";
import { fontVariables } from "@/lib/fonts";
import { cn } from "@/lib/utils";

// Static on purpose: reading the locale here (headers) turns statically rendered pages dynamic at runtime and 500s.
export const metadata: Metadata = { title: "Page not found | Oboya Horticulture", robots: { index: false, follow: false } };

export default async function GlobalNotFound() {
  const locale = routing.defaultLocale;
  const messages = { ...(await import(`../../messages/${locale}/index`)).default };
  delete messages.admin;
  const t = await getTranslations({ locale, namespace: "common" });

  return (
    <html lang={locale} className={cn(fontVariables, "h-full scroll-smooth")}>
      <body className="flex min-h-full flex-col font-body antialiased">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <AppProviders>
            <a
              href="#main"
              className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[300] focus:rounded-full focus:bg-oboya-blue-dark focus:px-5 focus:py-3 focus:text-sm focus:font-semibold focus:text-white"
            >
              {t("skipToContent")}
            </a>
            <SiteLayout>
              <Container className="flex min-h-[60vh] items-center justify-center py-20">
                <NotFoundPage
                  title={t("notFoundTitle")}
                  description={t("notFoundDesc")}
                  backHomeLabel={t("backHome")}
                />
              </Container>
            </SiteLayout>
          </AppProviders>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
