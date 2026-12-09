import { Skeleton } from "@/components/ui/skeleton";
import { TableSkeleton } from "@/components/admin/common/states";

export default function CustomersLoading() {
  return (
    <div className="space-y-4" aria-busy="true">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-80" />
      <Skeleton className="h-8 w-full max-w-xl" />
      <TableSkeleton columns={6} rows={8} />
    </div>
  );
}
