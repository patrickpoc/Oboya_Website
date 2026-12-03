import "server-only";

import {
  getBlogPageSettings,
  replaceBlogPageSettingsCache,
  saveBlogPageSettings as saveMemory,
  type BlogPageSettings,
} from "@/lib/cms/repositories/blog-page-repository";
import {
  readCmsDocumentData,
  writeCmsDocumentData,
} from "@/lib/cms/server/cms-document.server";
import { readCmsDocumentChecked } from "@/lib/cms/server/strict-read";

export const BLOG_PAGE_DOC_ID = "blog-page";

function isBlogPage(value: unknown): value is BlogPageSettings {
  return Boolean(
    value &&
      typeof value === "object" &&
      "heroTitle" in value && "metaTitle" in value
  );
}

export async function readBlogPageSettingsDurable(): Promise<BlogPageSettings> {
  const remote = await readCmsDocumentData(BLOG_PAGE_DOC_ID);
  if (isBlogPage(remote)) {
    replaceBlogPageSettingsCache(remote);
  }
  return getBlogPageSettings();
}

/** Save baseline: throws on a failed read; the cache changes only on success. */
export async function readBlogPageSettingsStrict(): Promise<BlogPageSettings> {
  const remote = await readCmsDocumentChecked(BLOG_PAGE_DOC_ID, isBlogPage);
  if (remote) replaceBlogPageSettingsCache(remote);
  return getBlogPageSettings();
}

export async function saveBlogPageSettingsDurable(
  settings: BlogPageSettings
): Promise<BlogPageSettings> {
  await readBlogPageSettingsStrict();
  const saved = saveMemory(settings);
  await writeCmsDocumentData(BLOG_PAGE_DOC_ID, "blog", saved);
  return saved;
}
