import { NextResponse } from "next/server";
import { withApprovalErrors } from "@/lib/cms/server/approvals.server";
import type { BlogAuthor } from "@/lib/cms/repositories/blog-authors-repository";
import {
  deleteBlogAuthorDurable,
  readBlogAuthorsStrict,
  saveBlogAuthorDurable,
} from "@/lib/cms/server/blog-authors.server";
import { revalidateBlogPages } from "@/lib/cms/revalidate-site";
import { auditChange } from "@/lib/cms/server/audit-logs.server";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";

async function handleGET() {
  const auth = await cmsGuard("blog", "view");
  if ("response" in auth) return auth.response;
  return NextResponse.json(await readBlogAuthorsStrict());
}

async function handlePOST(request: Request) {
  const auth = await cmsGuard("blog", "edit");
  if ("response" in auth) return auth.response;
  const body = (await request.json()) as BlogAuthor;
  const before = (await readBlogAuthorsStrict()).find((a) => a.id === body.id);
  const saved = await saveBlogAuthorDurable(body);
  await auditChange({
    user: auth.user,
    module: "blog",
    entityType: "blog_author",
    entityId: body.id,
    label: body.name,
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
  const before = (await readBlogAuthorsStrict()).find((a) => a.id === id);
  await deleteBlogAuthorDurable(id);
  await auditChange({
    user: auth.user,
    module: "blog",
    entityType: "blog_author",
    entityId: id,
    label: before?.name ?? id,
    action: "delete",
    before,
  });
  revalidateBlogPages();
  return NextResponse.json({ ok: true });
}

export const GET = withApprovalErrors("Failed to load authors", handleGET);
export const POST = withApprovalErrors("Failed to save author", handlePOST);
export const DELETE = withApprovalErrors("Failed to delete author", handleDELETE);
