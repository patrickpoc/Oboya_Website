import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { OrderDetailView } from "@/components/account/orders/OrderDetailView";
import { requireCustomer } from "@/lib/account/dal.server";
import { loadOrderDetail } from "@/lib/account/orders.server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const t = await getTranslations({ locale, namespace: "account.order" });
  return { title: t("metaTitle", { reference: id.slice(0, 40) }), robots: { index: false, follow: false } };
}

/** Accepts the order id (links from checkout/e-mails) or the public reference. */
export default async function AccountOrderPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const { user } = await requireCustomer(locale, `/${locale}/account/orders/${encodeURIComponent(id)}`);
  if (!id || id.length > 40) notFound();
  const order = await loadOrderDetail(id, user.id);
  if (!order) notFound();
  return <OrderDetailView initial={order} />;
}
