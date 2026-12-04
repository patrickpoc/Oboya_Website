"use client";

import { TITLE_CLASS } from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";
import { motion } from "framer-motion";
import { Container } from "@/components/ui/container";
import { InteractiveWorldMap } from "@/components/sections/InteractiveWorldMap";
import { fadeInUp, revealViewport } from "@/lib/animations";
import type { MapConnection, MapFlagSize, ResolvedMapLocation } from "@/lib/map-locations";

interface GlobalPresenceProps {
  locations: ResolvedMapLocation[];
  connections?: MapConnection[];
  mapAlt: string;
  title?: string;
  showConnections?: boolean;
  showPinDots?: boolean;
  flagSize?: MapFlagSize;
}

export function GlobalPresence({
  locations,
  connections,
  mapAlt,
  title,
  showConnections = true,
  showPinDots = false,
  flagSize,
}: GlobalPresenceProps) {
  const t = useTranslations("globalPresence");
  const heading = title ?? t("title");

  return (
    <section id="global-presence" className="border-t border-oboya-green/35 bg-white py-[var(--section-y)]">
      <Container>
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={revealViewport}
          variants={fadeInUp}
          className="mb-10 md:mb-14"
        >
          <h2 className={cn(TITLE_CLASS, "mx-auto max-w-3xl text-center text-oboya-blue-dark text-balance")}>
            {heading}
          </h2>
        </motion.div>

        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={revealViewport}
          variants={fadeInUp}
          className="relative mx-auto w-full max-w-4xl md:max-w-6xl"
        >
          <InteractiveWorldMap
            locations={locations}
            connections={connections}
            showConnections={showConnections}
            showPinDots={showPinDots}
            flagSize={flagSize}
            mapAlt={mapAlt}
          />
        </motion.div>
      </Container>
    </section>
  );
}
