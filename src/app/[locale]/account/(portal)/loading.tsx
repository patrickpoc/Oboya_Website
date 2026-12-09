import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

export default function AccountLoading() {
  const t = useTranslations("account");
  return (
    <div className="space-y-4" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{t("loading")}</span>
      <Skeleton className="h-9 w-2/3 max-w-xs rounded-lg bg-white" />
      <Skeleton className="h-24 rounded-2xl bg-white" />
      <Skeleton className="h-20 rounded-2xl bg-white" />
      <Skeleton className="h-20 rounded-2xl bg-white" />
    </div>
  );
}
