import { Building2, Package, ShoppingBag, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

const LINKS = [
  { key: "shop", href: "/shop", icon: ShoppingBag },
  { key: "orders", href: "/account/orders", icon: Package },
  { key: "company", href: "/account/company", icon: Building2 },
  { key: "profile", href: "/account/profile", icon: UserRound },
] as const;

export function QuickLinks() {
  const t = useTranslations("account.dashboard");
  return (
    <section aria-labelledby="quick-links-title">
      <h2 id="quick-links-title" className="text-base font-semibold text-oboya-blue-dark">{t("quickTitle")}</h2>
      <ul className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        {LINKS.map(({ key, href, icon: Icon }) => (
          <li key={key}>
            <Link
              href={href}
              className="flex min-h-[4.5rem] items-center gap-3 rounded-2xl border border-border/60 bg-white p-4 text-sm font-medium text-oboya-blue-dark shadow-[var(--shadow-card)] hover:border-oboya-green/50 focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none"
            >
              <Icon className="size-5 shrink-0 text-oboya-blue" aria-hidden />
              <span className="min-w-0">{t(`quick.${key}`)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
