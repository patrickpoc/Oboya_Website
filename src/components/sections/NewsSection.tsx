import { News, type NewsPreviewItem } from "@/components/sections/News";
import { externalHref, isExternalPost } from "@/lib/cms/news-external";
import { isNewsPost } from "@/lib/cms/repositories/blog-categories-repository";
import { readBlogCategories, readBlogPosts } from "@/lib/cms/readers";
import { pickLocalized } from "@/lib/cms/utils";

interface NewsSectionProps {
  locale: string;
}

export async function NewsSection({ locale }: NewsSectionProps) {
  const categories = await readBlogCategories();
  const items: NewsPreviewItem[] = (await readBlogPosts())
    .filter((post) => isNewsPost(post, categories) && (!isExternalPost(post) || externalHref(post)))
    .slice(0, 2)
    .map((post) => {
      const title = pickLocalized(post.title, locale);
      const href = externalHref(post);
      return {
        title,
        image: post.featuredImage,
        href: href ?? `/news/${post.slug}`,
        ...(href ? { external: true, sourceName: post.sourceName } : {}),
      };
    });

  return <News items={items} />;
}
