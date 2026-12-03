import { LEAD_CLASS, TITLE_CLASS } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { Container } from "@/components/ui/container";

interface InnerPageHeroProps {
  eyebrow: string;
  title: string;
  description: string;
}

export function InnerPageHero({ eyebrow, title, description }: InnerPageHeroProps) {
  return (
    <section className="border-b border-border/60 bg-oboya-soft-white py-16 md:py-20">
      <Container>
        <p className="mb-4 text-sm font-medium tracking-[0.2em] text-oboya-green uppercase">
          {eyebrow}
        </p>
        <h1 className={cn(TITLE_CLASS, "max-w-3xl text-oboya-blue-dark text-balance")}>
          {title}
        </h1>
        <p className={cn(LEAD_CLASS, "mt-6 max-w-2xl text-oboya-blue-dark")}>
          {description}
        </p>
      </Container>
    </section>
  );
}
