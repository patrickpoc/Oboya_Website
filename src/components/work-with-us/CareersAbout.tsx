import { BODY_CLASS, LEAD_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import Image from "next/image";
import { CircleCheck } from "lucide-react";
import type { CareersView } from "./careers-view";

export function CareersAbout({ c }: { c: CareersView }) {
  return (
    <>
      <section className="grid lg:grid-cols-[45fr_55fr]" aria-labelledby="careers-why">
        <div className="bg-oboya-blue-dark px-[var(--container-padding)] py-14 text-white lg:px-16 lg:py-20">
          <h2 id="careers-why" className={TITLE_CLASS}>
            {c.text.whyTitle}
          </h2>
          <p className={cn(LEAD_CLASS, "mt-6 max-w-md text-white/85")}>{c.text.whyP1}</p>
          <p className={`${BODY_CLASS} mt-4 max-w-md text-white/85`}>{c.text.whyP2}</p>
        </div>
        <ul className="grid content-center gap-x-10 gap-y-8 bg-oboya-soft-white px-[var(--container-padding)] py-14 sm:grid-cols-2 lg:px-16 lg:py-20">
          {c.benefits.map((b) => (
            <li key={b.id} className="flex gap-3">
              <CircleCheck className="mt-0.5 size-5 shrink-0 text-oboya-green" strokeWidth={1.5} aria-hidden />
              <div>
                <p className="text-sm font-bold text-oboya-blue-dark">{b.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-oboya-blue-dark">{b.description}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <div className="relative aspect-[4/5] w-full sm:aspect-[16/9] lg:aspect-[21/9]">
        <Image
          src={c.photoUrl}
          alt={c.text.photoAlt}
          fill
          sizes="100vw"
          className="object-cover object-[center_35%]"
        />
      </div>
    </>
  );
}
