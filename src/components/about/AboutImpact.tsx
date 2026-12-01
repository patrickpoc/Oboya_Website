"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Container } from "@/components/ui/container";
import { NumbersGrid } from "@/components/about/NumbersGrid";
import { fadeInUp } from "@/lib/animations";
import { pickLocalized } from "@/lib/cms/utils";
import type { AboutPageSettings } from "@/lib/cms/repositories/about-page-repository";
import { cn } from "@/lib/utils";

interface AboutImpactProps {
  data: AboutPageSettings["impact"];
  labels: AboutPageSettings["labels"];
  locale: string;
}

export function AboutImpact({ data, labels, locale }: AboutImpactProps) {
  const reduceMotion = useReducedMotion();
  const title = pickLocalized(data.title, locale);
  const description = data.description ? pickLocalized(data.description, locale).trim() : "";
  const eyebrow = data.eyebrow
    ? pickLocalized(data.eyebrow, locale)
    : null;

  const reveal = reduceMotion
    ? undefined
    : ({
        initial: "hidden" as const,
        whileInView: "visible" as const,
        viewport: { once: true, margin: "-80px" },
      } as const);

  return (
    <section className="border-t border-oboya-green/35 bg-white py-[clamp(5rem,11vw,9rem)]">
      <Container>
        <motion.div
          {...(reveal ?? {})}
          initial={reveal ? "hidden" : false}
          variants={reduceMotion ? undefined : fadeInUp}
          className="mx-auto mb-12 max-w-3xl text-center md:mb-16"
        >
          {eyebrow ? (
            <p className="font-body text-[0.8125rem] font-medium tracking-[0.04em] text-oboya-green md:text-sm">
              {eyebrow}
            </p>
          ) : null}
          <h2
            className={cn(
              "whitespace-pre-line font-display text-[clamp(1.75rem,3.2vw,2.75rem)] font-light tracking-[-0.02em] text-oboya-blue-dark text-balance",
              eyebrow && "mt-4"
            )}
          >
            {title}
          </h2>
        </motion.div>

        <motion.div
          {...(reveal ?? {})}
          initial={reveal ? "hidden" : false}
          variants={reduceMotion ? undefined : fadeInUp}
        >
          <NumbersGrid stats={data.stats} labels={labels} locale={locale} />
        </motion.div>

        {description ? (
          <motion.p
            {...(reveal ?? {})}
            initial={reveal ? "hidden" : false}
            variants={reduceMotion ? undefined : fadeInUp}
            className="mx-auto mt-[clamp(3rem,7vw,6rem)] max-w-3xl text-center font-body text-base leading-[1.6] text-oboya-blue-dark text-balance md:text-[1.0625rem]"
          >
            {description}
          </motion.p>
        ) : null}
      </Container>
    </section>
  );
}
