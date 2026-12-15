import { BODY_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { Container } from "@/components/ui/container";

interface CaseStudyPerspectiveProps {
  title: string;
  quote: string;
  author: string;
  company: string;
}

export function CaseStudyPerspective({
  title,
  quote,
  author,
  company,
}: CaseStudyPerspectiveProps) {
  if (!quote?.trim()) return null;

  // Glue the opening mark to the first word and the closing mark to the last
  // word so neither ever wraps onto a line by itself.
  const text = quote.trim();
  const firstEnd = text.search(/\s/);
  const lastStart = text.search(/\S+$/);
  const single = firstEnd === -1;
  const firstWord = single ? "" : text.slice(0, firstEnd);
  const middle = single ? "" : text.slice(firstEnd, lastStart);
  const last = single ? text : text.slice(lastStart);

  return (
    <section className="bg-white py-[var(--section-y)]">
      <Container>
        <h2 className={cn(TITLE_CLASS, "text-center text-oboya-blue-dark")}>
          {title}
        </h2>

        <figure className="relative mx-auto mt-10 max-w-4xl bg-oboya-blue px-8 py-10 shadow-[0_18px_50px_-28px_rgba(1,32,63,0.55)] md:mt-14 md:px-14 md:py-14">
          <blockquote className="relative">
            <p className={`${BODY_CLASS} text-white/95 italic [overflow-wrap:anywhere]`}>
              <span className={single ? undefined : "whitespace-nowrap"}>
                <span
                  aria-hidden
                  className="mr-0.5 align-baseline font-display text-[1.6em] leading-none text-oboya-blue-light/70 not-italic"
                >
                  “
                </span>
                {firstWord}
              </span>
              {middle}
              <span className={single ? undefined : "whitespace-nowrap"}>
                {last}
                <span
                  aria-hidden
                  className="ml-0.5 align-baseline font-display text-[1.6em] leading-none text-oboya-blue-light/70 not-italic"
                >
                  ”
                </span>
              </span>
            </p>
          </blockquote>
          <figcaption className="relative mt-8 space-y-1 md:mt-10">
            {author ? (
              <p className="font-body text-xs font-semibold tracking-[0.14em] text-white uppercase">
                {author}
              </p>
            ) : null}
            {company ? (
              <p className="font-body text-xs font-medium tracking-[0.12em] text-white/75 uppercase">
                {company}
              </p>
            ) : null}
          </figcaption>
        </figure>
      </Container>
    </section>
  );
}
