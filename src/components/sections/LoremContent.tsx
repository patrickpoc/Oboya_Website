"use client";

import { BODY_CLASS } from "@/components/ui/typography";
import { useTranslations } from "next-intl";
import { Container } from "@/components/ui/container";

export function LoremContent() {
  const t = useTranslations("common");

  return (
    <section className="py-16 md:py-20">
      <Container size="narrow">
        <div className="flex flex-col gap-6">
          <p className={`${BODY_CLASS} text-oboya-blue-dark`}>
            {t("loremP1")}
          </p>
          <p className={`${BODY_CLASS} text-oboya-blue-dark`}>
            {t("loremP2")}
          </p>
          <p className={`${BODY_CLASS} text-oboya-blue-dark`}>
            {t("loremP3")}
          </p>
          <p className={`${BODY_CLASS} text-oboya-blue-dark`}>
            {t("loremP4")}
          </p>
        </div>
      </Container>
    </section>
  );
}
