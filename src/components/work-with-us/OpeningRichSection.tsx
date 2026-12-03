import { BODY_CLASS, SUBTITLE_CLASS } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
/** Server component: renders HTML that was sanitized on read (sanitizeRichHtml). Hidden when empty. */
export function OpeningRichSection({ id, title, html }: { id: string; title: string; html: string }) {
  if (!html.replace(/<[^>]*>/g, "").trim()) return null;
  return (
    <section aria-labelledby={id} className="py-6 first:pt-0 last:pb-0">
      <h2 id={id} className={cn(SUBTITLE_CLASS, "text-oboya-blue-dark")}>
        {title}
      </h2>
      <div
        className={`${BODY_CLASS} rich-text-content mt-3 max-w-none text-oboya-blue-dark [&_a]:text-oboya-blue-light`}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </section>
  );
}
