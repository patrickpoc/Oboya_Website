"use client";

import { useTranslations } from "next-intl";
import { ErrorState } from "@/components/admin/common/states";

export default function OrdersError({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations("admin.orders");
  return <ErrorState message={t("loadFailed")} onRetry={reset} />;
}
