"use client";

import { BODY_CLASS, SUBTITLE_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { useEffect, useRef } from "react";
import { CheckCircle2, Clock, Mail, Search } from "lucide-react";
import { Container } from "@/components/ui/container";
import { Link } from "@/i18n/navigation";
import { fill, type CareersView } from "./careers-view";

const ICONS = [Search, Clock, Mail];

const btn =
  "inline-flex min-h-11 items-center justify-center rounded-full px-6 text-sm font-semibold tracking-wider uppercase transition-colors";

export function ThanksContent({ openingTitle, talentPool = false, c }: { openingTitle?: string | null; talentPool?: boolean; c: CareersView }) {
  const t = c.text;
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div className="bg-oboya-soft-white">
      <section className="bg-oboya-blue-dark pb-36 pt-16 md:pb-44 md:pt-20">
        <Container className="text-center">
          <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-oboya-green/20">
            <CheckCircle2 className="size-9 text-oboya-green-light" aria-hidden />
          </span>
          <p className="mt-6 text-sm font-medium tracking-wide text-white/80">{t.thanksEyebrow}</p>
          <h1
            ref={headingRef}
            tabIndex={-1}
            className={cn(TITLE_CLASS, "mx-auto mt-4 max-w-3xl text-white outline-none")}
          >
            {talentPool ? t.thanksTalentPoolTitle : t.thanksTitle}
          </h1>
          <p className={`${BODY_CLASS} mx-auto mt-5 max-w-2xl text-white/80`}>
            {talentPool ? t.thanksTalentPoolLine : openingTitle ? fill(t.thanksOpeningLine, { title: openingTitle }) : t.thanksGenericLine}
          </p>
        </Container>
      </section>

      <section className="relative -mt-20 pb-20 md:-mt-36 md:pb-28">
        <Container size="wide">
          <div className="rounded-sm bg-white px-4 py-8 shadow-[var(--shadow-card)] sm:px-8 md:px-12 md:py-12">
            <h2 className={cn(SUBTITLE_CLASS, "text-oboya-blue-dark")}>{t.thanksNextTitle}</h2>
            <ol className="mt-6 grid gap-6 md:grid-cols-3">
              {c.thanksSteps.map((s, i) => {
                const Icon = ICONS[i % ICONS.length];
                return (
                <li key={s.id} className="flex gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-oboya-blue-dark text-white">
                    <Icon className="size-4" aria-hidden />
                    <span className="sr-only">{i + 1}</span>
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-oboya-blue-dark">{s.title}</p>
                    <p className="text-sm text-oboya-blue-dark">{s.description}</p>
                  </div>
                </li>
                );
              })}
            </ol>
            <p className="mt-8 text-sm text-oboya-blue-dark">
              {t.thanksPrivacy}{" "}
              <Link href="/privacy#recruitment" className="text-oboya-blue underline underline-offset-2 hover:text-oboya-blue-light">
                {t.thanksPrivacyLink}
              </Link>
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/work" className={`${btn} bg-oboya-blue-dark text-white hover:bg-oboya-blue`}>
                {t.thanksSeeOpenings}
              </Link>
              <Link
                href="/"
                className={`${btn} border border-oboya-blue-dark text-oboya-blue-dark hover:bg-oboya-blue-dark hover:text-white`}
              >
                {t.thanksBackHome}
              </Link>
            </div>
          </div>
        </Container>
      </section>
    </div>
  );
}
