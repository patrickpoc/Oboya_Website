"use client";

import { SolutionsCta } from "@/components/solutions/SolutionsCta";

interface HomeCtaProps {
  title: string;
  description: string;
  buttonLabel: string;
  href: string;
  imageSrc: string;
}

export function HomeCta({ title, description, buttonLabel, href, imageSrc }: HomeCtaProps) {
  return (
    <SolutionsCta
      title={title}
      description={description}
      buttonLabel={buttonLabel}
      href={href}
      imageSrc={imageSrc}
      size="compact"
    />
  );
}
