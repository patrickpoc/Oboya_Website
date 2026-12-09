"use client";

import { Building2, LayoutDashboard, Package, ShieldCheck, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentType } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { useAccountSummary } from "@/hooks/useAccountSummary";
import { cn } from "@/lib/utils";

const FOCUS_RING = "focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none";

type Item = { key: "overview" | "orders" | "company" | "profile" | "privacy"; href: "/account" | "/account/orders" | "/account/company" | "/account/profile" | "/account/privacy"; icon: ComponentType<{ className?: string }> };
const ITEMS: Item[] = [
  { key: "overview", href: "/account", icon: LayoutDashboard },
  { key: "orders", href: "/account/orders", icon: Package },
  { key: "company", href: "/account/company", icon: Building2 },
  { key: "profile", href: "/account/profile", icon: UserRound },
  { key: "privacy", href: "/account/privacy", icon: ShieldCheck },
];

/**
 * Account section navigation: vertical list from `lg` up, one scrollable row of chips below.
 * Badges come from the shared account summary (quotes to review + unread messages; incomplete registration).
 */
export function AccountNav() {
  const t = useTranslations("account.nav");
  const pathname = usePathname() ?? "";
  const { summary } = useAccountSummary();
  const signedIn = summary.status === "signedIn";
  const actionCount = signedIn ? summary.actionNeeded : 0;
  const incomplete = signedIn && summary.incomplete;

  const isActive = (href: string) => (href === "/account" ? pathname === "/account" : pathname === href || pathname.startsWith(`${href}/`));

  return (
    <nav aria-label={t("label")} className="lg:sticky lg:top-[9.5rem]">
      <ul className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0 lg:pb-0 [&::-webkit-scrollbar]:hidden">
        {ITEMS.map(({ key, href, icon: Icon }) => {
          const active = isActive(href);
          const badge = key === "orders" ? actionCount : 0;
          const dot = (key === "company" || key === "profile") && incomplete;
          return (
            <li key={key} className="shrink-0 snap-start">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative inline-flex h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-colors lg:w-full lg:rounded-xl lg:px-3",
                  active
                    ? "border-oboya-blue bg-oboya-blue text-white lg:border-transparent lg:bg-oboya-blue/10 lg:text-oboya-blue"
                    : "border-border bg-white text-oboya-blue-dark hover:border-oboya-green/50 hover:bg-oboya-soft-white",
                  FOCUS_RING
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span>{t(key)}</span>
                {badge > 0 ? (
                  <span className="ml-1 inline-flex min-w-5 items-center justify-center rounded-full bg-oboya-orange px-1.5 text-[11px] leading-5 font-bold text-white lg:ml-auto">
                    {badge > 99 ? "99+" : badge}
                    <span className="sr-only"> {t("actionBadge", { count: badge })}</span>
                  </span>
                ) : null}
                {dot ? (
                  <span className="ml-1 size-2.5 rounded-full bg-oboya-orange lg:ml-auto" role="img" aria-label={t("incompleteBadge")} />
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
