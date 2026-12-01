import { News, type NewsPreviewItem } from "@/components/sections/News";
import { isNewsPost } from "@/lib/cms/repositories/blog-categories-repository";
import { readBlogCategories, readBlogPosts } from "@/lib/cms/readers";
import { pickLocalized } from "@/lib/cms/utils";

interface NewsSectionProps {
  locale: string;
}

export async function NewsSection({ locale }: NewsSectionProps) {
  const categories = await readBlogCategories();
  const items: NewsPreviewItem[] = (await readBlogPosts())
    .filter((post) => isNewsPost(post, categories))
    .slice(0, 2)
    .map((post) => ({
      title: pickLocalized(post.title, locale),
      image: post.featuredImage,
      href: `/news/${post.slug}`,
    }));

  return <News items={items} />;
}
