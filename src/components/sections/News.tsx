"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { motion } from "framer-motion";
import { ArrowRight, ExternalLink } from "lucide-react";
import { Container } from "@/components/ui/container";
import { SectionTitle } from "@/components/ui/section-title";
import { Link } from "@/i18n/navigation";
import { fadeInUp, staggerContainer } from "@/lib/animations";

export interface NewsPreviewItem {
  title: string;
  image?: string;
  href: string;
  /** External press item: href is an https URL opened in a new tab. */
  external?: boolean;
  sourceName?: string;
}

interface NewsProps {
  items: NewsPreviewItem[];
}

export function News({ items }: NewsProps) {
  const t = useTranslations("news");

  return (
    <section className="bg-oboya-soft-white py-[var(--section-y-sm)]">
      <Container>
        <div className="mb-10 flex flex-col gap-6 md:mb-14 md:flex-row md:items-end md:justify-between">
          <SectionTitle
            eyebrow={t("eyebrow")}
            title={t("title")}
            description={t("description")}
          />
          <Link
            href="/news"
            className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-oboya-blue transition-colors hover:text-oboya-green"
          >
            {t("viewAll")}
            <ArrowRight className="size-4" />
          </Link>
        </div>

        <motion.div
          variants={staggerContainer}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-80px" }}
          className="grid gap-6 md:grid-cols-2"
        >
          {items.map((item) => (
            <motion.article
              key={item.href}
              variants={fadeInUp}
              className="group overflow-hidden rounded-2xl border border-border/60 bg-white shadow-[var(--shadow-subtle)] transition-shadow hover:shadow-[var(--shadow-card)]"
            >
              <CardLink item={item} ariaLabel={item.external ? t("externalLinkLabel", { title: item.title, source: item.sourceName ?? "" }) : undefined}>
                <div className="relative aspect-[16/10] sm:aspect-auto sm:w-2/5">
                  {item.image ? (
                    <Image
                      src={item.image}
                      alt={item.title}
                      fill
                      className="object-cover"
                      sizes="(max-width: 640px) 100vw, 240px"
                    />
                  ) : (
                    <div className="absolute inset-0 bg-gradient-to-br from-oboya-blue-dark/20 to-oboya-green/20" />
                  )}
                </div>
                <div className="flex flex-1 flex-col justify-center p-6">
                  <h3 className="text-lg font-semibold leading-snug text-oboya-blue-dark transition-colors group-hover:text-oboya-green">
                    {item.title}
                  </h3>
                  <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-oboya-blue">
                    {item.external ? item.sourceName || t("readMore") : t("readMore")}
                    {item.external ? <ExternalLink className="size-3.5" aria-hidden /> : <ArrowRight className="size-3.5" />}
                  </span>
                </div>
              </CardLink>
            </motion.article>
          ))}
        </motion.div>
      </Container>
    </section>
  );
}

function CardLink({ item, ariaLabel, children }: { item: NewsPreviewItem; ariaLabel?: string; children: React.ReactNode }) {
  const className = "flex flex-col sm:flex-row";
  if (item.external) {
    return (
      <a href={item.href} target="_blank" rel="noopener noreferrer" aria-label={ariaLabel} className={className}>
        {children}
      </a>
    );
  }
  return (
    <Link href={item.href} className={className}>
      {children}
    </Link>
  );
}
