import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export type CaseStudyImagePosition = "left" | "right";

interface CaseStudyFact {
  label: string;
  value: string;
}

interface CaseStudyContentBlockProps {
  title: string;
  /** Short labelled facts (Client, Country, Industry). */
  facts: CaseStudyFact[];
  /** Headline result sentence, shown as its own block under a divider. */
  result?: CaseStudyFact;
  /** Short result bullets; when non-empty they replace the result text. */
  resultBullets?: string[];
  /** Short highlight metric, hidden when empty. */
  metric?: string;
  imageSrc: string;
  imageAlt: string;
  href: string;
  ctaLabel: string;
  imagePosition?: CaseStudyImagePosition;
}

export function CaseStudyContentBlock({
  title,
  facts,
  result,
  resultBullets = [],
  metric,
  imageSrc,
  imageAlt,
  href,
  ctaLabel,
  imagePosition = "left",
}: CaseStudyContentBlockProps) {
  const imageLeft = imagePosition === "left";
  const shortFacts = facts.filter((fact) => fact.value);
  const hasResult = Boolean(result?.value) || resultBullets.length > 0;

  return (
    <article className="grid grid-cols-12 items-center gap-x-3 gap-y-4 sm:items-stretch sm:gap-x-5 md:gap-x-7 lg:gap-x-10">
      <div
        className={cn(
          "relative col-span-12 min-w-0 sm:col-span-6 sm:self-stretch",
          !imageLeft && "sm:col-start-7"
        )}
      >
        <div
          className={cn(
            "pointer-events-none absolute inset-0 bg-[#e8ebe9]",
            imageLeft
              ? "translate-x-[-0.3rem] translate-y-[0.3rem] sm:translate-x-[-0.5rem] sm:translate-y-[0.5rem] md:translate-x-[-0.7rem] md:translate-y-[0.7rem]"
              : "translate-x-[-0.3rem] translate-y-[0.3rem] sm:translate-x-[0.5rem] sm:translate-y-[0.5rem] md:translate-x-[0.7rem] md:translate-y-[0.7rem]"
          )}
          aria-hidden
        />
        <div className="relative aspect-[5/4] w-full overflow-hidden bg-oboya-soft-white sm:aspect-[4/3] sm:min-h-full">
          <Image
            src={imageSrc}
            alt={imageAlt}
            fill
            className="object-cover"
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 45vw, 38vw"
          />
        </div>
      </div>

      <div
        className={cn(
          "flex min-w-0 flex-col col-span-12 sm:col-span-6 sm:justify-center sm:py-2",
          imageLeft ? "sm:col-start-7" : "sm:col-start-1 sm:row-start-1"
        )}
      >
        <h3 className="max-w-[22rem] font-display text-[clamp(1.125rem,1.9vw,1.5rem)] font-semibold leading-[1.25] tracking-[-0.02em] text-oboya-blue-dark text-pretty">
          {title}
        </h3>
        <div className="mt-3 h-0.5 w-10 bg-oboya-orange sm:w-12" aria-hidden />
        {metric ? (
          <p className="mt-3 font-display text-[1.0625rem] font-semibold leading-snug text-oboya-green">
            {metric}
          </p>
        ) : null}

        {(shortFacts.length > 0 || hasResult) && (
          <dl className="mt-4 grid max-w-[26rem] grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 border-l-2 border-oboya-green/60 pl-4 font-body text-[0.875rem] leading-[1.5] sm:mt-5 md:text-[0.9375rem]">
            {shortFacts.map((fact) => (
              <div key={fact.label} className="contents">
                <dt className="font-semibold text-oboya-blue-dark">{fact.label}:</dt>
                <dd className="text-oboya-blue">{fact.value}</dd>
              </div>
            ))}
            {hasResult && result && (
              <div className="contents">
                <dt
                  className={cn(
                    "col-span-2 font-semibold text-oboya-blue-dark",
                    shortFacts.length > 0 &&
                      "mt-2 border-t border-oboya-blue-dark/10 pt-3.5 sm:mt-2.5"
                  )}
                >
                  {result.label}:
                </dt>
                {resultBullets.length > 0 ? (
                  <dd className="col-span-2">
                    <ul className="space-y-1.5 text-oboya-blue-dark/80">
                      {resultBullets.map((item, i) => (
                        <li key={i} className="flex gap-2.5 text-pretty">
                          <span
                            aria-hidden
                            className="mt-[0.55em] size-1.5 shrink-0 rounded-full bg-oboya-green"
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </dd>
                ) : (
                  <dd className="col-span-2 line-clamp-3 text-oboya-blue-dark/80 text-pretty">
                    {result.value}
                  </dd>
                )}
              </div>
            )}
          </dl>
        )}

        <Link
          href={href}
          className="group mt-4 inline-flex min-h-10 items-center gap-2.5 self-start rounded-full py-1 pr-2 font-display text-[0.8125rem] font-semibold tracking-[0.08em] text-oboya-blue-dark uppercase transition-colors hover:text-oboya-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-oboya-blue-light focus-visible:ring-offset-2 sm:mt-5"
        >
          <span
            aria-hidden
            className="flex size-8 shrink-0 items-center justify-center rounded-full border border-oboya-blue-dark/35 text-oboya-blue-dark transition-colors group-hover:border-oboya-green group-hover:bg-oboya-green group-hover:text-white"
          >
            <ArrowRight className="size-3.5" />
          </span>
          {ctaLabel}
        </Link>
      </div>
    </article>
  );
}
