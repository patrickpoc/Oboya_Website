import { FormSkeleton } from "@/components/admin/common/states";

export default function OrderDetailLoading() {
  return <FormSkeleton sections={2} fields={4} />;
}
