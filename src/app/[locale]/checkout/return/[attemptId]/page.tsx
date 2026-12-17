import type { Metadata } from "next";
import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CheckoutReturn } from "@/components/checkout/CheckoutReturn";
import { SiteLayout } from "@/components/layouts/SiteLayout";

type Props = { params: Promise<{ locale: string; attemptId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "checkout.return" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

export default async function CheckoutReturnRoute({ params }: Props) {
  const { locale, attemptId } = await params;
  setRequestLocale(locale);
  return (
    <SiteLayout>
      <Suspense fallback={null}>
        {/* Only the attempt id from the path is used; query params (collection_status, ...) are never read. */}
        <CheckoutReturn attemptId={attemptId} />
      </Suspense>
    </SiteLayout>
  );
}
