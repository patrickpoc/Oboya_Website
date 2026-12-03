import { NextResponse } from "next/server";
import { withApprovalErrors } from "@/lib/cms/server/approvals.server";
import type { BlogCategory } from "@/lib/cms/repositories/blog-categories-repository";
import {
  deleteBlogCategoryDurable,
  readBlogCategoriesStrict,
  saveBlogCategoryDurable,
} from "@/lib/cms/server/blog-categories.server";
import { revalidateBlogPages } from "@/lib/cms/revalidate-site";
import { auditChange } from "@/lib/cms/server/audit-logs.server";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";

function categoryLabel(c: BlogCategory) {
  return c.name?.en || c.id;
}

async function handleGET() {
  const auth = await cmsGuard("blog", "view");
  if ("response" in auth) return auth.response;
  return NextResponse.json(await readBlogCategoriesStrict());
}

async function handlePOST(request: Request) {
  const auth = await cmsGuard("blog", "edit");
  if ("response" in auth) return auth.response;
  const body = (await request.json()) as BlogCategory;
  const before = (await readBlogCategoriesStrict()).find((c) => c.id === body.id);
  const saved = await saveBlogCategoryDurable(body);
  await auditChange({
    user: auth.user,
    module: "blog",
    entityType: "blog_category",
    entityId: body.id,
    label: categoryLabel(body),
    action: before ? "update" : "create",
    before,
    after: body,
  });
  revalidateBlogPages();
  return NextResponse.json(saved, { status: 201 });
}

async function handleDELETE(request: Request) {
  const auth = await cmsGuard("blog", "delete");
  if ("response" in auth) return auth.response;
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }
  const before = (await readBlogCategoriesStrict()).find((c) => c.id === id);
  await deleteBlogCategoryDurable(id);
  await auditChange({
    user: auth.user,
    module: "blog",
    entityType: "blog_category",
    entityId: id,
    label: before ? categoryLabel(before) : id,
    action: "delete",
    before,
  });
  revalidateBlogPages();
  return NextResponse.json({ ok: true });
}

export const GET = withApprovalErrors("Failed to load categories", handleGET);

export const POST = withApprovalErrors("Failed to save category", handlePOST);

export const DELETE = withApprovalErrors("Failed to delete category", handleDELETE);
