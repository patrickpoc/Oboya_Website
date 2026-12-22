"use client";

import { useTranslations } from "next-intl";

export function AdminGateMessage({ kind }: { kind: "unavailable" | "forbidden" }) {
  const t = useTranslations("admin.gate");
  return (
    <div className="flex min-h-screen items-center justify-center p-8 text-sm text-muted-foreground">
      {t(kind)}
    </div>
  );
}
