import { Link } from "@/i18n/navigation";
import Image from "next/image";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { cn } from "@/lib/utils";

const DECORATIVE_IMAGE = {
  src: "/assets/homepage/greenhouse-technology.webp",
} as const;

export interface NotFoundPageProps {
  title: string;
  description: string;
  backHomeLabel: string;
  homeHref?: string;
  className?: string;
}

export function NotFoundPage({
  title,
  description,
  backHomeLabel,
  homeHref = "/",
  className,
}: NotFoundPageProps) {
  return (
    <Empty className={cn("w-full max-w-lg border-none", className)}>
      <EmptyHeader>
        <EmptyMedia>
          <Image
            src={DECORATIVE_IMAGE.src}
            alt=""
            width={128}
            height={128}
            sizes="128px"
            className="size-28 rounded-full object-cover ring-4 ring-background md:size-32"
          />
        </EmptyMedia>
        <p className="text-sm font-medium tracking-[0.2em] text-oboya-blue uppercase">
          404
        </p>
        <EmptyTitle className="font-display text-2xl font-semibold text-oboya-blue-dark md:text-3xl">
          <h1 className="font-semibold">{title}</h1>
        </EmptyTitle>
        <EmptyDescription className="max-w-md">{description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link
          href={homeHref}
          className={buttonVariants({
            size: "cta",
            className: "bg-oboya-green text-oboya-blue-dark hover:bg-oboya-green/90",
          })}
        >
          {backHomeLabel}
        </Link>
      </EmptyContent>
    </Empty>
  );
}
