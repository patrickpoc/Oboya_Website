import Image from "next/image";
import { ArrowRight, ExternalLink } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Container } from "@/components/ui/container";
import { cn } from "@/lib/utils";

export interface RelatedContentItem {
  id: string;
  href: string;
  /** Opens in a new tab (external press items). */
  external?: boolean;
  /** "Blog" / "News" / "Case Study". */
  kindLabel: string;
  category?: string;
  title: string;
  date?: string;
  excerpt?: string;
  imageSrc?: string;
  readLabel: string;
}

const tagClass =
  "border border-oboya-blue-dark/15 bg-white px-2 py-1 text-xs font-semibold leading-none";
const linkClass =
  "mt-auto inline-flex items-center gap-2 pt-5 text-xs font-semibold text-oboya-blue-dark after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-oboya-blue-light";

/** "Featured case studies & related insights" grid: shared by Solutions category pages and Oboya Terra. Renders nothing when empty. */
export function RelatedContentSection({
  title,
  items,
  className,
  cardClassName = "bg-oboya-soft-white",
}: {
  title: string;
  items: RelatedContentItem[];
  className?: string;
  /** Card body background; use bg-white on a soft-white section. */
  cardClassName?: string;
}) {
  if (items.length === 0) return null;
  return (
    <section
      aria-labelledby="related-content-heading"
      className={cn("bg-white py-[clamp(2.5rem,5vw,4.5rem)]", className)}
    >
      <Container>
        <h2 id="related-content-heading" className="font-body text-base font-semibold text-oboya-green">
          {title}
        </h2>
        <div className="mt-4 h-px w-full bg-oboya-green-light/70" aria-hidden />
        <ul className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-2 md:gap-10">
          {items.map((item) => {
            const linkInner = (
              <>
                <span className="underline underline-offset-2">{item.readLabel}</span>
                {item.external ? (
                  <ExternalLink className="size-4" aria-hidden />
                ) : (
                  <ArrowRight className="size-4" aria-hidden />
                )}
                <span className="sr-only">: {item.title}</span>
              </>
            );
            return (
              <li key={item.id}>
                <article className="group relative flex h-full flex-col">
                  <div className="relative aspect-[3/2] overflow-hidden bg-oboya-soft-white">
                    {item.imageSrc ? (
                      <Image
                        src={item.imageSrc}
                        alt=""
                        fill
                        sizes="(min-width: 768px) 50vw, 100vw"
                        className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                      />
                    ) : (
                      <div className="absolute inset-0 bg-gradient-to-br from-oboya-blue-dark/20 to-oboya-green/20" />
                    )}
                    <div className="absolute left-3 right-3 top-3 flex flex-wrap items-start gap-2 [&>span]:whitespace-nowrap">
                      <span className={`${tagClass} uppercase text-oboya-green`}>{item.kindLabel}</span>
                      {item.category ? (
                        <span className={`${tagClass} text-oboya-blue-light`}>{item.category}</span>
                      ) : null}
                    </div>
                  </div>
                  <div className={cn("flex flex-1 flex-col p-5 md:p-7", cardClassName)}>
                    <h3 className="font-body text-[15px] font-semibold text-oboya-blue-dark">{item.title}</h3>
                    {item.date ? (
                      <p className="mt-2 font-body text-sm text-oboya-blue-dark">{item.date}</p>
                    ) : null}
                    {item.excerpt ? (
                      <p className="mt-3 line-clamp-3 font-body text-sm leading-relaxed text-oboya-blue-dark">
                        {item.excerpt}
                      </p>
                    ) : null}
                    {item.external ? (
                      <a href={item.href} target="_blank" rel="noopener noreferrer" className={linkClass}>
                        {linkInner}
                      </a>
                    ) : (
                      <Link href={item.href} className={linkClass}>
                        {linkInner}
                      </Link>
                    )}
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      </Container>
    </section>
  );
}
