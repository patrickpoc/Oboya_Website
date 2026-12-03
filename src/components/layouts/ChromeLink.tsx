import type { ComponentProps } from "react";
import { Link } from "@/i18n/navigation";

type Props = Omit<ComponentProps<"a">, "href"> & { href: string };

/** CMS-managed link: internal paths use the i18n Link; https/mailto/tel use a plain anchor. */
export function ChromeLink({ href, children, ...rest }: Props) {
  if (href.startsWith("/")) {
    return (
      <Link href={href} {...rest}>
        {children}
      </Link>
    );
  }
  const external = href.startsWith("http");
  return (
    <a href={href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})} {...rest}>
      {children}
    </a>
  );
}
