import { notFound } from "next/navigation";
import { OrderDetail } from "@/components/admin/orders/OrderDetail";
import { UUID_RE } from "@/lib/cms/customers/validation";

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  return <OrderDetail id={id} />;
}
