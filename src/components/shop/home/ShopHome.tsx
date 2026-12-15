"use client";

import { Container } from "@/components/ui/container";
import dynamic from "next/dynamic";
import { CategoryGrid } from "@/components/shop/home/CategoryGrid";
import { DepartmentStrip } from "@/components/shop/home/DepartmentStrip";
import { HeroCarousel } from "@/components/shop/home/HeroCarousel";
import { TrustStrip } from "@/components/shop/home/TrustStrip";

// Product carousels sit below the fold: split them out of the initial bundle.
const BestSellers = dynamic(() => import("@/components/shop/home/BestSellers").then((m) => m.BestSellers));
const OffersStrip = dynamic(() => import("@/components/shop/home/OffersStrip").then((m) => m.OffersStrip));
const RecentlyViewed = dynamic(() => import("@/components/shop/home/RecentlyViewed").then((m) => m.RecentlyViewed));
const PickedForYou = dynamic(() => import("@/components/shop/home/PickedForYou").then((m) => m.PickedForYou));

function Band({ children }: { children: React.ReactNode }) {
  return (
    <Container size="wide" className="py-6 empty:hidden md:py-10">
      {children}
    </Container>
  );
}

/** Shop landing (no search/filters). */
export function ShopHome() {
  return (
    <>
      <HeroCarousel />
      <Band>
        <CategoryGrid />
      </Band>
      <Band>
        <BestSellers />
      </Band>
      <Band>
        <OffersStrip />
      </Band>
      <Band>
        <RecentlyViewed />
      </Band>
      <Band>
        <PickedForYou />
      </Band>
      <Band>
        <DepartmentStrip />
      </Band>
      <Band>
        <TrustStrip />
      </Band>
    </>
  );
}
