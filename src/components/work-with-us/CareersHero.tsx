import { LEAD_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import type { CareersView } from "./careers-view";
import { Container } from "@/components/ui/container";

export function CareersHero({ c }: { c: CareersView }) {
  return (
    <section className="bg-white py-20 md:py-24">
      <Container className="text-center">
        <h1 className={cn(TITLE_CLASS, "text-oboya-blue-dark")}>
          {c.text.introEyebrow}
        </h1>
        <p className={cn(LEAD_CLASS, "mx-auto mt-4 max-w-xl text-oboya-blue-dark")}>
          {c.text.introTitle}
        </p>
      </Container>
    </section>
  );
}
