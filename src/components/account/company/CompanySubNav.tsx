"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/** Company / Addresses / Team tabs (team hidden for individual accounts). Rolling chips on mobile. */
export function CompanySubNav({ showTeam }: { showTeam: boolean }) {
  const t = useTranslations("account.company.tabs");
  const pathname = usePathname() ?? "";
  const items = [
    { key: "company", href: "/account/company" },
    { key: "addresses", href: "/account/company/addresses" },
    ...(showTeam ? [{ key: "team", href: "/account/company/team" }] : []),
  ] as const;
  return (
    <nav aria-label={t("label")} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
      <ul className="flex gap-2">
        {items.map(({ key, href }) => {
          const active = pathname === href;
          return (
            <li key={key} className="shrink-0">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-11 items-center rounded-full border px-4 text-sm font-medium whitespace-nowrap focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none",
                  active ? "border-oboya-blue bg-oboya-blue text-white" : "border-border bg-white text-oboya-blue-dark hover:bg-oboya-soft-white"
                )}
              >
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
