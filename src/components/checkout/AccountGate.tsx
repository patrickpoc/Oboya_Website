"use client";

import { useTranslations } from "next-intl";
import { LoginFlow, type LoginFlags } from "@/components/account/auth/LoginFlow";

/** Inline sign-in at checkout. The cart lives in localStorage and is untouched. */
export function AccountGate({ flags, locale, onDone }: { flags: LoginFlags; locale: string; onDone: () => void }) {
  const t = useTranslations("checkout");
  return (
    <section className="mt-5 md:mt-8" aria-labelledby="checkout-gate-title">
      <h2 id="checkout-gate-title" className="text-lg font-semibold text-oboya-blue-dark">{t("gateTitle")}</h2>
      <p className="mb-4 mt-1 text-sm text-oboya-blue-dark/70">{t("gateLead")}</p>
      <LoginFlow next={`/${locale}/checkout`} initialStaffError={false} flags={flags} onDone={onDone} headingAs="h2" />
    </section>
  );
}
