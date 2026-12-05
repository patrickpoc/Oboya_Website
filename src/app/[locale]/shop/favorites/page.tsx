import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteLayout } from "@/components/layouts/SiteLayout";
import { FavoritesPageContent } from "@/components/shop/favorites/FavoritesPageContent";
import { routing } from "@/i18n/routing";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "shop" });

  return {
    title: t("favorites.metaTitle"),
    description: t("favorites.description"),
    robots: { index: false },
    alternates: {
      languages: Object.fromEntries(
        routing.locales.map((loc) => [loc, `/${loc}/shop/favorites`])
      ),
    },
  };
}

export default async function ShopFavoritesPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <SiteLayout>
      <Suspense>
        <FavoritesPageContent />
      </Suspense>
    </SiteLayout>
  );
}
