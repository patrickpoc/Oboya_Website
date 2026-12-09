"use client";

import NextLink from "next/link";
import { useTranslations } from "next-intl";

/** Shown after a save when the page was opened from checkout (`next` already passed through safeAccountNext). */
export function BackToCheckout({ href }: { href: string }) {
  const t = useTranslations("account.completeness");
  return (
    <NextLink href={href} className="inline-flex min-h-11 items-center font-medium text-oboya-blue underline">
      {t("backToCheckout")}
    </NextLink>
  );
}
