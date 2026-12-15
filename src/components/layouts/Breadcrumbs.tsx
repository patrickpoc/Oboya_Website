import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { Container } from "@/components/ui/container";

export interface BreadcrumbItem {
  name: string;
  /** Locale-prefixed path, same shape fed to buildBreadcrumbListJsonLd. */
  path: string;
}

/** Discreet visible trail; items match the BreadcrumbList JSON-LD (first = home). */
export async function Breadcrumbs({
  items,
  variant = "light",
}: {
  items: BreadcrumbItem[];
  variant?: "light" | "dark";
}) {
  const dark = variant === "dark";
  const [locale, t] = await Promise.all([
    getLocale(),
    getTranslations("common"),
  ]);
  const trail = items.map((item, i) => ({
    name: i === 0 ? t("breadcrumbHome") : item.name,
    href: item.path.replace(new RegExp(`^/${locale}(?=/|$)`), "") || "/",
  }));

  return (
    <nav
      aria-label={t("breadcrumbLabel")}
      className={
        dark ? "bg-oboya-blue-dark" : "border-b border-border/60 bg-white"
      }
    >
      <Container>
        <ol
          className={cn(
            "flex flex-wrap items-center gap-x-1.5 py-2 text-[0.8125rem] leading-5",
            dark ? "text-white" : "text-oboya-blue-dark",
          )}
        >
          {trail.map((crumb, i) => {
            const last = i === trail.length - 1;
            return (
              <li
                key={crumb.href}
                className="flex min-w-0 items-center gap-1.5"
              >
                {last ? (
                  <span aria-current="page" className="truncate font-medium">
                    {crumb.name}
                  </span>
                ) : (
                  <>
                    <Link
                      href={crumb.href}
                      className="underline-offset-2 hover:underline"
                    >
                      {crumb.name}
                    </Link>
                    <span
                      aria-hidden
                      className={
                        dark ? "text-white/60" : "text-oboya-blue-dark/50"
                      }
                    >
                      /
                    </span>
                  </>
                )}
              </li>
            );
          })}
        </ol>
      </Container>
    </nav>
  );
}
