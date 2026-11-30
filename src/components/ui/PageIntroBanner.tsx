import { cn } from "@/lib/utils";

export const PAGE_INTRO_HERO_SECTION_CLASS =
  "relative min-h-[calc((100svh-4rem)/2)] overflow-hidden bg-oboya-blue-dark md:min-h-[calc((100svh-5rem)/2)]";

/** Horizontal + vertical padding for half-viewport intro banners. */
export const PAGE_INTRO_INNER_CLASS =
  "relative z-10 flex min-h-[inherit] w-full flex-col items-center justify-center px-[clamp(2.75rem,11vw,6.5rem)] py-[clamp(1.5rem,3.5vw,2.25rem)] pt-16 md:pt-20";

/** Shared hero title / body styles (centered, light display title). */
export const PAGE_INTRO_TITLE_CLASS =
  "text-center font-display text-[clamp(1.55rem,3.2vw,2.35rem)] font-light leading-[1.15] tracking-[-0.01em] text-white text-balance";
export const PAGE_INTRO_BODY_CLASS =
  "mx-auto mt-5 whitespace-pre-line text-center font-body text-[0.9375rem] font-normal leading-relaxed text-white/90 text-pretty md:text-base";

interface PageIntroBannerProps {
  title: string;
  body: string;
  /** Optional lead line above the title (kept for pages that already show it). */
  lead?: string;
  className?: string;
  titleAs?: "h1" | "h2";
}

/**
 * Shared dark intro banner — same layout language as the Solutions hero text block
 * (half-viewport, centered stack, extended hairline, stretched body).
 */
export function PageIntroBanner({
  title,
  body,
  lead,
  className,
  titleAs = "h1",
}: PageIntroBannerProps) {
  const TitleTag = titleAs;

  return (
    <section className={cn(PAGE_INTRO_HERO_SECTION_CLASS, className)}>
      <div className={PAGE_INTRO_INNER_CLASS}>
        <div className="w-full max-w-[var(--container-max)]">
          {lead ? (
            <p className="mb-3 text-center font-body text-sm text-white/85 md:text-base">{lead}</p>
          ) : null}
          <TitleTag className={PAGE_INTRO_TITLE_CLASS}>{title}</TitleTag>
          <p className={cn(PAGE_INTRO_BODY_CLASS, "max-w-3xl")}>{body}</p>
        </div>
      </div>
    </section>
  );
}
