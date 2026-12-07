import { BODY_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { Fragment } from "react";
import { getLocale } from "next-intl/server";
import { Container } from "@/components/ui/container";
import { readCaseStudiesPageSettings } from "@/lib/cms/readers";
import { pickLocalized } from "@/lib/cms/utils";

export async function CaseStudiesIntro() {
  const [locale, s] = await Promise.all([getLocale(), readCaseStudiesPageSettings()]);

  return (
    <section className="bg-white pt-[clamp(2rem,4vw,3.25rem)] pb-[clamp(4rem,8vw,6.5rem)]">
      <Container>
        <div className="mx-auto grid w-full min-w-0 grid-cols-12 items-start gap-x-4 gap-y-4 md:gap-x-8 lg:w-[90%] lg:gap-x-10">
          <h2 className={cn(TITLE_CLASS, "col-span-12 text-oboya-blue-dark md:col-span-6 text-pretty")}>
            {pickLocalized(s.introTitle, locale).split("\n").map((line, i) => (
              <Fragment key={i}>
                {i > 0 && <br />}
                {line}
              </Fragment>
            ))}
          </h2>
          <p className={`${BODY_CLASS} col-span-12 md:col-span-6 tracking-normal text-oboya-blue-dark lg:pt-0.5`}>
            {pickLocalized(s.introBody, locale)}
          </p>
        </div>
      </Container>
    </section>
  );
}
