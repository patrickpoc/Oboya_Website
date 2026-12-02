import type { CmsBlogPost } from "@/lib/cms/repositories/blog-repository";
import type { BlogAuthor } from "@/lib/cms/repositories/blog-authors-repository";

/** Current author name when `authorId` matches a registered author; else the name stored on the post. */
export function resolveBlogPostAuthor(
  post: Pick<CmsBlogPost, "author" | "authorId">,
  authors: BlogAuthor[]
): string {
  const match = post.authorId ? authors.find((a) => a.id === post.authorId) : undefined;
  return match?.name || post.author;
}
