"use client";

import { Container } from "@/components/ui/container";
import { BestSellers } from "@/components/shop/home/BestSellers";
import { CategoryGrid } from "@/components/shop/home/CategoryGrid";
import { DepartmentStrip } from "@/components/shop/home/DepartmentStrip";
import { HeroCarousel } from "@/components/shop/home/HeroCarousel";
import { OffersStrip } from "@/components/shop/home/OffersStrip";
import { PickedForYou } from "@/components/shop/home/PickedForYou";
import { RecentlyViewed } from "@/components/shop/home/RecentlyViewed";
import { TrustStrip } from "@/components/shop/home/TrustStrip";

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
