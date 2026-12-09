"use client";

import { useTranslations } from "next-intl";
import { ErrorState } from "@/components/admin/common/states";

export default function CustomersError({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations("admin.customers");
  return <ErrorState message={t("loadFailed")} onRetry={reset} />;
}
