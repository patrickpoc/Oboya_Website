import Image from "next/image";
import { ChevronRight, ExternalLink } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

interface BlogCardProps {
  slug: string;
  title: string;
  categoryLabel: string;
  date: string;
  image?: string;
  /** Detail route prefix; defaults to the blog. */
  basePath?: string;
  className?: string;
  /** External press item: opens this https URL in a new tab instead of a detail page. */
  externalHref?: string;
  sourceName?: string;
  externalAriaLabel?: string;
}

export function BlogCard({ slug, title, categoryLabel, date, image, basePath = "/blog", className, externalHref, sourceName, externalAriaLabel }: BlogCardProps) {
  return (
    <article
      className={cn(
        "group flex flex-col overflow-hidden bg-white shadow-[var(--shadow-subtle)] transition-shadow hover:shadow-[var(--shadow-card)]",
        className
      )}
    >
      <CardLink
        href={externalHref}
        internalHref={`${basePath}/${slug}`}
        ariaLabel={externalAriaLabel}
        className="flex flex-1 flex-col focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-oboya-green"
      >
        <div className="relative aspect-[4/3] bg-oboya-blue-dark/10">
          {image ? (
            <Image
              src={image}
              alt=""
              fill
              className="object-cover"
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-oboya-blue-dark/20 to-oboya-green/20" />
          )}
        </div>

        <div className="flex flex-1 flex-col p-5">
          <p className="flex items-center justify-between gap-2 text-sm text-oboya-blue">
            <span>{categoryLabel}</span>
            {externalHref && sourceName && (
              <span className="rounded-full bg-oboya-blue/10 px-2.5 py-0.5 text-xs font-medium text-oboya-blue">
                {sourceName}
              </span>
            )}
          </p>
          <h2 className="mt-2 line-clamp-3 text-base leading-snug font-medium text-oboya-blue-dark md:text-lg">
            {title}
          </h2>
          <div className="mt-auto flex items-center justify-between gap-4 pt-5">
            <time className="text-xs font-medium tracking-wide text-oboya-blue-dark uppercase">
              {date}
            </time>
            <span
              aria-hidden
              className="flex size-8 shrink-0 items-center justify-center rounded-full border border-oboya-green text-oboya-green transition-colors group-hover:bg-oboya-green group-hover:text-oboya-blue-dark"
            >
              {externalHref ? <ExternalLink className="size-4" /> : <ChevronRight className="size-4" />}
            </span>
          </div>
        </div>
      </CardLink>
    </article>
  );
}

function CardLink({
  href,
  internalHref,
  ariaLabel,
  className,
  children,
}: {
  href?: string;
  internalHref: string;
  ariaLabel?: string;
  className: string;
  children: React.ReactNode;
}) {
  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" aria-label={ariaLabel} className={className}>
        {children}
      </a>
    );
  }
  return (
    <Link href={internalHref} className={className}>
      {children}
    </Link>
  );
}
