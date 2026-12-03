import { Navbar } from "@/components/layouts/Navbar";
import { getLocale } from "next-intl/server";
import { readSiteHeader } from "@/lib/cms/readers";
import { Footer } from "@/components/layouts/Footer";

interface SiteLayoutProps {
  children: React.ReactNode;
  /** Solid navbar palette. Default light matches most marketing pages. */
  navbarSolidTone?: "light" | "dark";
}

export async function SiteLayout({
  children,
  navbarSolidTone = "light",
}: SiteLayoutProps) {
  const header = await readSiteHeader(await getLocale());
  return (
    <>
      <Navbar header={header} transparent={false} solidTone={navbarSolidTone} />
      <main className="min-h-screen pt-16 md:pt-18">{children}</main>
      <Footer />
    </>
  );
}
