import { Navbar } from "@/components/layouts/Navbar";
import { getLocale } from "next-intl/server";
import { readSiteHeader } from "@/lib/cms/readers";
import { Footer } from "@/components/layouts/Footer";
import { Breadcrumbs, type BreadcrumbItem } from "@/components/layouts/Breadcrumbs";

interface SiteLayoutProps {
  children: React.ReactNode;
  /** Solid navbar palette. Default light matches most marketing pages. */
  navbarSolidTone?: "light" | "dark";
  /** Visible breadcrumb trail (same items as the BreadcrumbList JSON-LD). */
  breadcrumbs?: BreadcrumbItem[];
  breadcrumbVariant?: "light" | "dark";
}

export async function SiteLayout({
  children,
  navbarSolidTone = "light",
  breadcrumbs,
  breadcrumbVariant,
}: SiteLayoutProps) {
  const header = await readSiteHeader(await getLocale());
  return (
    <>
      <Navbar header={header} transparent={false} solidTone={navbarSolidTone} />
      <main id="main" className="min-h-screen pt-16 md:pt-18">
        {breadcrumbs && <Breadcrumbs items={breadcrumbs} variant={breadcrumbVariant} />}
        {children}
      </main>
      <Footer />
    </>
  );
}
