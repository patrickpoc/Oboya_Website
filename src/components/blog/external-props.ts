import { externalHref } from "@/lib/cms/news-external";
import type { CmsBlogPost } from "@/lib/cms/repositories/blog-repository";
import { pickLocalized } from "@/lib/cms/utils";

/** Card/hero props for external press items; empty for normal articles. */
export function externalProps(
  post: CmsBlogPost,
  locale: string,
  t: (key: "externalLinkLabel", values: { title: string; source: string }) => string
) {
  const href = externalHref(post);
  if (!href) return {};
  const sourceName = post.sourceName ?? "";
  return {
    externalHref: href,
    sourceName,
    externalAriaLabel: t("externalLinkLabel", { title: pickLocalized(post.title, locale), source: sourceName }),
  };
}
