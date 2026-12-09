import { notFound } from "next/navigation";
import { CustomerDetail } from "@/components/admin/customers/CustomerDetail";
import { UUID_RE } from "@/lib/cms/customers/validation";

export default async function CustomerDetailPage({ params }: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await params;
  if (!UUID_RE.test(companyId)) notFound();
  return <CustomerDetail id={companyId} />;
}
