import "server-only";

import {
  getBlogPosts,
  replaceBlogPostsCache,
  saveBlogPost as savePostMemory,
  deleteBlogPost as deletePostMemory,
  reorderBlogPosts,
  type CmsBlogPost,
} from "@/lib/cms/repositories/blog-repository";
import { validateBlogPostForSave, type PostValidationError } from "@/lib/cms/news-external";
import { readBlogCategoriesStrict } from "@/lib/cms/server/blog-categories.server";
import { sanitizeLocalizedRichHtml } from "@/lib/cms/sanitize-rich-html.server";
import {
  readCmsDocumentData,
  writeCmsDocumentData,
} from "@/lib/cms/server/cms-document.server";
import { readCmsDocumentChecked } from "@/lib/cms/server/strict-read";

export const BLOG_POSTS_DOC_ID = "blog-posts";

function isPosts(value: unknown): value is CmsBlogPost[] {
  return Array.isArray(value);
}

export async function readBlogPostsDurable(options?: {
  fresh?: boolean;
}): Promise<CmsBlogPost[]> {
  const remote = await readCmsDocumentData(BLOG_POSTS_DOC_ID, {
    fresh: options?.fresh,
  });
  if (isPosts(remote) && remote.length >= 0) {
    replaceBlogPostsCache(remote);
  }
  return getBlogPosts();
}

/** Save baseline: throws on a failed read; the cache changes only on success. */
export async function readBlogPostsStrict(): Promise<CmsBlogPost[]> {
  const remote = await readCmsDocumentChecked(BLOG_POSTS_DOC_ID, isPosts);
  if (remote) replaceBlogPostsCache(remote);
  return getBlogPosts();
}

export class BlogPostValidationError extends Error {
  constructor(public readonly fields: PostValidationError[]) {
    super("The post is incomplete or invalid.");
    this.name = "BlogPostValidationError";
  }
}

/** Throws BlogPostValidationError when an external-link post breaks the save rules. */
export async function assertBlogPostValid(post: CmsBlogPost): Promise<void> {
  if (post.kind !== "external") return;
  const result = validateBlogPostForSave(post, await readBlogCategoriesStrict());
  if (!result.ok) throw new BlogPostValidationError(result.errors);
}

export async function saveBlogPostDurable(
  post: CmsBlogPost
): Promise<CmsBlogPost> {
  await assertBlogPostValid(post);
  const stored = (await readBlogPostsStrict()).find((p) => p.id === post.id);
  if (stored && (stored.kind ?? "article") !== (post.kind ?? "article")) {
    throw new BlogPostValidationError([{ field: "kind" }]);
  }
  const saved = savePostMemory({
    ...post,
    body: sanitizeLocalizedRichHtml(post.body),
  });
  await writeCmsDocumentData(BLOG_POSTS_DOC_ID, "blog", getBlogPosts());
  return saved;
}

export async function reorderBlogPostsDurable(
  orderedIds: string[]
): Promise<CmsBlogPost[]> {
  await readBlogPostsStrict();
  const next = reorderBlogPosts(orderedIds);
  await writeCmsDocumentData(BLOG_POSTS_DOC_ID, "blog", next);
  return next;
}

export async function deleteBlogPostDurable(id: string): Promise<boolean> {
  await readBlogPostsStrict();
  const ok = deletePostMemory(id);
  if (ok) {
    await writeCmsDocumentData(BLOG_POSTS_DOC_ID, "blog", getBlogPosts());
  }
  return ok;
}
