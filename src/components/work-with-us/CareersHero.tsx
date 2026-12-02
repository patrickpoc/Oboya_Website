import type { CareersView } from "./careers-view";
import { Container } from "@/components/ui/container";

export function CareersHero({ c }: { c: CareersView }) {
  return (
    <section className="bg-white py-20 md:py-24">
      <Container className="text-center">
        <h1 className="font-display text-[clamp(2.25rem,4.5vw,3.5rem)] leading-tight font-light text-oboya-blue-dark">
          {c.text.introEyebrow}
        </h1>
        <p className="mx-auto mt-4 max-w-xl font-body text-sm leading-relaxed text-oboya-blue-dark md:text-base">
          {c.text.introTitle}
        </p>
      </Container>
    </section>
  );
}
