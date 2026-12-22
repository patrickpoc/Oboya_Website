import Image from "next/image";
import { Container } from "@/components/ui/container";
import { cn } from "@/lib/utils";

export type StoryImagePosition = "left" | "right";

interface CaseStudyStorySectionProps {
  imageSrc: string;
  imageAlt: string;
  imagePosition?: StoryImagePosition;
  children: React.ReactNode;
}

export function CaseStudyStorySection({
  imageSrc,
  imageAlt,
  imagePosition = "right",
  children,
}: CaseStudyStorySectionProps) {
  const imageLeft = imagePosition === "left";

  return (
    <section className="overflow-x-clip bg-white py-[clamp(3rem,7vw,5.5rem)]">
      <Container>
        <div className="mx-auto grid w-full min-w-0 grid-cols-12 items-center gap-x-4 gap-y-8 md:gap-x-9 md:gap-y-0 lg:w-[90%] lg:gap-x-[3.15rem] xl:gap-x-[3.6rem]">
          <div
            className={cn(
              "relative order-2 col-span-12 min-w-0 md:order-none md:col-span-6",
              imageLeft ? "md:col-start-1" : "md:col-start-7"
            )}
          >
            <div
              className={cn(
                "pointer-events-none absolute inset-0 bg-oboya-soft-white",
                imageLeft
                  ? "translate-x-[-0.4rem] translate-y-[0.4rem] sm:translate-x-[-0.75rem] sm:translate-y-[0.75rem] md:translate-x-[-1.1rem] md:translate-y-[1.1rem]"
                  : "translate-x-[0.4rem] translate-y-[0.4rem] sm:translate-x-[0.75rem] sm:translate-y-[0.75rem] md:translate-x-[1.1rem] md:translate-y-[1.1rem]"
              )}
              aria-hidden
            />
            <div className="relative aspect-[4/3] w-full md:aspect-[4/5] overflow-hidden bg-oboya-soft-white">
              <Image
                src={imageSrc}
                alt={imageAlt}
                fill
                className="object-cover"
                sizes="(max-width: 768px) 100vw, (max-width: 1024px) 45vw, 43vw"
              />
            </div>
          </div>

          <div
            className={cn(
              "flex min-w-0 flex-col gap-6 sm:gap-8 md:gap-10 order-1 col-span-12 md:order-none md:col-span-6",
              imageLeft ? "md:col-start-7" : "md:col-start-1 md:row-start-1"
            )}
          >
            {children}
          </div>
        </div>
      </Container>
    </section>
  );
}
