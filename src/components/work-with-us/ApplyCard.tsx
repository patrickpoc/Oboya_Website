import { Link } from "@/i18n/navigation";
import type { PublicJobOpening } from "@/lib/cms/careers/public";
import type { CareersView } from "./careers-view";
import { OpeningMetaChips } from "./OpeningMetaChips";
import { ShareButtons } from "./ShareButtons";

const ctaClass =
  "inline-flex min-h-11 w-full items-center justify-center rounded-full bg-oboya-green px-6 text-sm font-semibold tracking-wider text-white uppercase transition-colors hover:bg-oboya-green/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oboya-green";

export function ApplyCard({
  opening,
  salary,
  url,
  c,
}: {
  opening: PublicJobOpening;
  salary?: string;
  url: string;
  c: CareersView;
}) {
  const t = c.text;
  return (
    <aside className="rounded-sm bg-white p-6 shadow-[var(--shadow-card)] lg:sticky lg:top-28">
      <h2 className="font-display text-xl font-semibold text-oboya-blue-dark">{t.detailApplyTitle}</h2>
      <p className="mt-2 text-sm text-oboya-blue-dark/70">{t.detailApplyDescription}</p>
      {salary ? (
        <p className="mt-4 text-sm">
          <span className="font-semibold text-oboya-blue-dark">{t.detailSalary}: </span>
          <span className="text-oboya-blue-dark/80">{salary}</span>
        </p>
      ) : null}
      <OpeningMetaChips opening={opening} className="mt-4" c={c} />
      <Link href={`/work/${opening.slug}/apply`} className={`${ctaClass} mt-6`}>
        {t.detailApplyCta}
      </Link>
      <div className="mt-6 border-t border-border/60 pt-5">
        <ShareButtons url={url} c={c} />
      </div>
    </aside>
  );
}

export function MobileApplyBar({ slug, c }: { slug: string; c: CareersView }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border/60 bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
      <Link href={`/work/${slug}/apply`} className={ctaClass}>
        {c.text.detailApplyMobileCta}
      </Link>
    </div>
  );
}
