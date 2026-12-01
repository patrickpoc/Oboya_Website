import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/brand/Logo";
import { Container } from "@/components/ui/container";
import { getFooterNavigation } from "@/constants/navigation";
import { Link } from "@/i18n/navigation";
import NextLink from "next/link";
import { siteConfig } from "@/constants/site";
import { CookieSettingsButton } from "@/components/privacy/CookieSettingsButton";

const LINKEDIN =
  "M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125zM7.119 20.452H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z";
const INSTAGRAM =
  "M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z";

export async function Footer() {
  const t = await getTranslations();
  const footerNavigation = getFooterNavigation((key) => t(key));
  const currentYear = new Date().getFullYear();

  return (
    <footer className="relative z-20 bg-oboya-soft-white pt-12 pb-8 md:pt-20 md:pb-10">
      <Container>
        <div className="grid gap-8 sm:grid-cols-2 md:gap-12 lg:grid-cols-6 lg:gap-10">
          <div className="lg:col-span-2">
            <Logo className="mb-6" />
            <div className="max-w-xs space-y-3 text-sm leading-relaxed text-oboya-blue-dark/60">
              <p>
                <a
                  href={`mailto:${siteConfig.company.email}`}
                  className="transition-colors hover:text-oboya-green"
                >
                  {siteConfig.company.email}
                </a>
              </p>
            </div>
            <div className="mt-6 flex gap-2">
              {[
                { href: siteConfig.social.linkedin, label: t("footer.linkedin"), d: LINKEDIN },
                { href: siteConfig.social.instagram, label: t("footer.instagram"), d: INSTAGRAM },
              ].map((s) => (
                <Link
                  key={s.href}
                  href={s.href}
                  aria-label={s.label}
                  className="inline-flex size-11 items-center justify-center rounded-full text-oboya-blue-dark/70 transition-colors hover:text-oboya-green focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oboya-blue"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
                    <path d={s.d} />
                  </svg>
                </Link>
              ))}
            </div>
          </div>

          <div>
            <h3 className="mb-5 text-sm font-semibold tracking-wider text-oboya-blue-dark uppercase">
              {t("footer.company")}
            </h3>
            <ul className="flex flex-col gap-3">
              {footerNavigation.company.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="inline-flex min-h-11 items-center text-sm text-oboya-blue-dark/55 transition-colors hover:text-oboya-green"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-5 text-sm font-semibold tracking-wider text-oboya-blue-dark uppercase">
              {t("footer.resources")}
            </h3>
            <ul className="flex flex-col gap-3">
              {footerNavigation.resources.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="inline-flex min-h-11 items-center text-sm text-oboya-blue-dark/55 transition-colors hover:text-oboya-green"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-5 text-sm font-semibold tracking-wider text-oboya-blue-dark uppercase">
              {t("footer.shopSection")}
            </h3>
            <ul className="flex flex-col gap-3">
              {footerNavigation.shop.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="inline-flex min-h-11 items-center text-sm text-oboya-blue-dark/55 transition-colors hover:text-oboya-green"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-16 flex flex-col items-center justify-between gap-4 border-t border-oboya-blue-dark/10 pt-8 sm:flex-row">
          <p className="text-xs text-oboya-blue-dark/50">
            &copy; {currentYear} {siteConfig.name}. {t("footer.rights")}
          </p>
          <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2 sm:justify-end">
            {footerNavigation.legal.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="inline-flex min-h-11 items-center text-xs text-oboya-green transition-colors hover:text-oboya-blue"
                >
                  {link.label}
                </Link>
              </li>
            ))}
            <li>
              <CookieSettingsButton
                label={t("footer.cookieSettings")}
                className="inline-flex min-h-11 items-center text-xs text-oboya-green transition-colors hover:text-oboya-blue"
              />
            </li>
            <li>
              <NextLink
                href="/admin/login"
                className="inline-flex min-h-11 items-center text-xs text-oboya-blue-dark/55 transition-colors hover:text-oboya-green"
              >
                {t("footer.adminLogin")}
              </NextLink>
            </li>
          </ul>
        </div>
      </Container>
    </footer>
  );
}
