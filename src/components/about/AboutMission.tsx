"use client";

import { LEAD_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import Image from "next/image";
import { motion, useReducedMotion } from "framer-motion";
import { Container } from "@/components/ui/container";
import { fadeInUp } from "@/lib/animations";
import { pickLocalized } from "@/lib/cms/utils";
import type { AboutPageSettings } from "@/lib/cms/repositories/about-page-repository";

interface AboutMissionProps {
  data: AboutPageSettings["mission"];
  locale: string;
}

export function AboutMission({ data, locale }: AboutMissionProps) {
  const reduceMotion = useReducedMotion();
  const title = pickLocalized(data.title, locale);
  const body = pickLocalized(data.body, locale);
  const eyebrow = data.eyebrow ? pickLocalized(data.eyebrow, locale).trim() : "";
  const image = data.images[0];

  return (
    <section className="border-t border-oboya-green/35 bg-white">
      <motion.div
        initial={reduceMotion ? false : "hidden"}
        whileInView={reduceMotion ? undefined : "visible"}
        viewport={{ once: true, margin: "-80px" }}
        variants={reduceMotion ? undefined : fadeInUp}
        className="grid lg:grid-cols-12"
      >
        {eyebrow ? (
          <div className="order-first lg:order-none lg:col-span-12">
            <Container className="pt-[clamp(3rem,6vw,5rem)] pb-[clamp(2rem,4vw,3rem)] text-center">
              <h2 className={cn(TITLE_CLASS, "text-oboya-blue-dark text-balance")}>
                {eyebrow}
              </h2>
            </Container>
          </div>
        ) : null}
        <div className="flex items-center bg-oboya-soft-white lg:col-span-7">
          <Container className="py-[clamp(3rem,7vw,6rem)] lg:max-w-none lg:pl-[max(var(--container-padding),calc((100vw-var(--container-max))/2+var(--container-padding)))] lg:pr-12">
            <h3 className={cn(TITLE_CLASS, "text-oboya-blue-dark")}>
              {title}
            </h3>
            <p className={cn(LEAD_CLASS, "mt-6 max-w-xl text-oboya-blue-dark")}>
              {body}
            </p>
          </Container>
        </div>

        {image ? (
          <div className="relative order-first aspect-[16/9] overflow-hidden bg-oboya-soft-white lg:order-none lg:col-span-5 lg:aspect-auto lg:min-h-full">
            <Image
              src={image.src}
              alt={pickLocalized(image.alt, locale)}
              fill
              className="object-cover"
              sizes="(max-width: 1024px) 100vw, 40vw"
            />
          </div>
        ) : null}
      </motion.div>
    </section>
  );
}
