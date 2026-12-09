"use client";

import { AlertCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useAccountFormat } from "@/components/account/use-account-format";
import type { FieldRef } from "@/lib/account/types";

/** Persistent until complete: lists the country's missing fields and deep-links to the company page. */
export function CompletenessBanner({ missing, countryCode }: { missing: FieldRef[]; countryCode: string }) {
  const t = useTranslations("account.completeness");
  const { country } = useAccountFormat();
  if (!missing.length) return null;
  const labels = Array.from(new Set(missing.map((m) => (m.startsWith("document:") ? t("fields.document") : t(`fields.${m}` as "fields.country")))));
  const focus = missing[0].startsWith("document:") ? "document" : missing[0];
  return (
    <section aria-labelledby="completeness-title" className="rounded-2xl border border-oboya-orange/40 bg-oboya-orange/5 p-4 shadow-[var(--shadow-card)] sm:p-5">
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 size-5 shrink-0 text-oboya-orange" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 id="completeness-title" className="text-base font-semibold text-oboya-blue-dark">{t("titleCount", { count: missing.length })}</h2>
          <p className="mt-1 text-sm text-oboya-blue-dark/80">{t("body", { country: country(countryCode), fields: labels.join(", ") })}</p>
          <Link
            href={{ pathname: "/account/company", query: { focus } }}
            className="mt-3 inline-flex h-11 items-center rounded-full bg-oboya-orange px-5 text-sm font-semibold text-white hover:bg-oboya-orange/90 focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none"
          >
            {t("cta")}
          </Link>
        </div>
      </div>
    </section>
  );
}
