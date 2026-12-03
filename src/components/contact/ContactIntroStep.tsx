"use client";

import { BODY_CLASS } from "@/components/ui/typography";
import Image from "next/image";
import { ChevronRight } from "lucide-react";
import type { ContactView } from "@/lib/cms/contact-page-view";
import { Container } from "@/components/ui/container";
import { PAGE_INTRO_BODY_CLASS, PAGE_INTRO_TITLE_CLASS } from "@/components/ui/PageIntroBanner";
import { cn } from "@/lib/utils";

export function ContactIntroStep({ onStart, view }: { onStart: () => void; view: ContactView }) {
  const t = view.text;

  return (
    <>
      <section className="bg-oboya-blue-dark pb-36 pt-16 md:pb-44 md:pt-20">
        <Container className="text-center">
          <h1 className={PAGE_INTRO_TITLE_CLASS}>{t.introEyebrow}</h1>
          <p className={cn(PAGE_INTRO_BODY_CLASS, "max-w-3xl")}>
            {t.introTitle}
          </p>
        </Container>
      </section>

      <section className="relative -mt-24 md:-mt-32">
        <Container>
          <div className="grid overflow-hidden rounded-sm bg-oboya-soft-white shadow-[var(--shadow-card)] md:grid-cols-[45fr_55fr]">
            <div className="relative aspect-[4/3] md:aspect-auto md:min-h-80">
              {/* Placeholder team photo */}
              <Image
                src={view.images.introImage}
                alt={t.introImageAlt}
                fill
                sizes="(min-width: 768px) 45vw, 100vw"
                className="object-cover"
              />
            </div>
            <div className="flex flex-col justify-center gap-5 px-6 py-10 text-oboya-blue-dark md:px-12 md:py-14">
              <p className={BODY_CLASS}>{t.introBody}</p>
              <p className={`${BODY_CLASS} font-bold`}>
                {t.introEmphasis}
              </p>
              <button
                type="button"
                onClick={onStart}
                className="group mt-2 inline-flex min-h-11 w-fit items-center gap-3 text-sm font-semibold text-oboya-blue-dark focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-oboya-blue-light"
              >
                <span className="flex size-8 items-center justify-center rounded-full border border-oboya-orange transition-colors group-hover:bg-oboya-orange group-hover:text-white">
                  <ChevronRight className="size-4" aria-hidden />
                </span>
                {t.introCta}
              </button>
            </div>
          </div>
        </Container>
      </section>
    </>
  );
}
