import { FormSkeleton } from "@/components/admin/common/states";

export default function CustomerDetailLoading() {
  return <FormSkeleton sections={1} fields={4} />;
}
