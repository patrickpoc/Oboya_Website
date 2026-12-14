import { getLocale, getTranslations } from "next-intl/server";
import { Logo } from "@/components/brand/Logo";
import { Container } from "@/components/ui/container";
import NextLink from "next/link";
import { ChromeLink } from "@/components/layouts/ChromeLink";
import { readSiteFooter, readSiteHeader } from "@/lib/cms/readers";
import { SOCIAL_NETWORKS } from "@/lib/cms/repositories/site-chrome-shared";
import { CookieSettingsButton } from "@/components/privacy/CookieSettingsButton";

const GRID_COLS: Record<number, string> = {
  2: "lg:grid-cols-2",
  3: "lg:grid-cols-3",
  4: "lg:grid-cols-4",
  5: "lg:grid-cols-5",
  6: "lg:grid-cols-6",
  7: "lg:grid-cols-7",
  8: "lg:grid-cols-8",
};

const LINK_CLASS =
  "inline-flex min-h-11 items-center text-sm text-oboya-blue-dark transition-colors hover:text-oboya-green";

export async function Footer() {
  const locale = await getLocale();
  const tFooter = await getTranslations("footer");
  const [f, header] = await Promise.all([readSiteFooter(locale), readSiteHeader(locale)]);
  const currentYear = new Date().getFullYear();

  return (
    <footer aria-label={tFooter("landmarkLabel")} className="relative z-20 bg-oboya-soft-white pt-12 pb-8 md:pt-20 md:pb-10">
      <Container>
        <div className={`grid gap-8 sm:grid-cols-2 md:gap-12 ${GRID_COLS[Math.min(8, Math.max(2, f.columns.length + 3))]} lg:gap-10`}>
          <div className="lg:col-span-2">
            <Logo className="mb-6" src={header.logoImage || undefined} />
            <div className="max-w-xs space-y-3 text-sm leading-relaxed text-oboya-blue-dark">
              {f.tagline && <p>{f.tagline}</p>}
              {f.email && (
                <p>
                  <a href={`mailto:${f.email}`} className="transition-colors hover:text-oboya-green">
                    {f.email}
                  </a>
                </p>
              )}
              {f.phone && (
                <p>
                  <a href={`tel:${f.phone.replace(/\s+/g, "")}`} className="transition-colors hover:text-oboya-green">
                    {f.phone}
                  </a>
                </p>
              )}
              {f.offices.map((o) => (
                <div key={o.id}>
                  {o.name && <p className="font-medium text-oboya-blue-dark">{o.name}</p>}
                  {o.address && <p>{o.address}</p>}
                  {o.phone && (
                    <p>
                      <a href={`tel:${o.phone.replace(/\s+/g, "")}`} className="transition-colors hover:text-oboya-green">
                        {o.phone}
                      </a>
                    </p>
                  )}
                  {o.email && (
                    <p>
                      <a href={`mailto:${o.email}`} className="transition-colors hover:text-oboya-green">
                        {o.email}
                      </a>
                    </p>
                  )}
                </div>
              ))}
            </div>
            {f.social.length > 0 && (
              <div className="mt-6 flex gap-2">
                {f.social.map((s) => (
                  <ChromeLink
                    key={s.id}
                    href={s.url}
                    aria-label={SOCIAL_NETWORKS[s.network].label}
                    className="inline-flex size-11 items-center justify-center rounded-full text-oboya-blue-dark transition-colors hover:text-oboya-green focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oboya-blue"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
                      <path d={SOCIAL_NETWORKS[s.network].path} />
                    </svg>
                  </ChromeLink>
                ))}
              </div>
            )}
          </div>

          {f.columns.map((col) => (
            <div key={col.id}>
              <h3 className="mb-5 text-sm font-semibold tracking-wider text-oboya-blue-dark uppercase">
                {col.title}
              </h3>
              <ul className="flex flex-col gap-3">
                {col.links.map((link) => (
                  <li key={link.id}>
                    <ChromeLink href={link.href} className={LINK_CLASS}>
                      {link.label}
                    </ChromeLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-16 flex flex-col items-center justify-between gap-4 border-t border-oboya-blue-dark/10 pt-8 sm:flex-row">
          <p className="text-xs text-oboya-blue-dark">
            &copy; {currentYear} {f.companyName}. {f.rights}
          </p>
          <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2 sm:justify-end">
            {f.legalLinks.map((link) => (
              <li key={link.id}>
                <ChromeLink
                  href={link.href}
                  className="inline-flex min-h-11 items-center text-xs text-oboya-blue transition-colors hover:text-oboya-blue"
                >
                  {link.label}
                </ChromeLink>
              </li>
            ))}
            {f.cookieSettings && (
              <li>
                <CookieSettingsButton
                  label={f.cookieSettings}
                  className="inline-flex min-h-11 items-center text-xs text-oboya-blue transition-colors hover:text-oboya-blue"
                />
              </li>
            )}
            {f.adminLogin && (
              <li>
                <NextLink
                  href="/admin/login"
                  className="inline-flex min-h-11 items-center text-xs text-oboya-blue-dark transition-colors hover:text-oboya-green"
                >
                  {f.adminLogin}
                </NextLink>
              </li>
            )}
          </ul>
        </div>
      </Container>
    </footer>
  );
}
