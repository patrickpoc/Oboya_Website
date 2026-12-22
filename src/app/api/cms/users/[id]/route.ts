import { NextResponse } from "next/server";
import { z } from "zod";
import {
  UserDeleteError,
  deleteCmsUserDurable,
  listCmsUsersDurable,
  updateCmsUserDurable,
} from "@/lib/cms/server/users.server";
import { auditChange } from "@/lib/cms/server/audit-logs.server";
import { cmsGuard, invalidateCachedSession } from "@/lib/cms/server/require-cms-auth";
import { readBoundedJson } from "@/lib/security/public-request";
import { isValidRoleId } from "@/lib/cms/permissions/access-types";
import type { CmsLocale, CmsRole, CmsUser } from "@/lib/cms/types";

type Params = { params: Promise<{ id: string }> };

const patchSchema = z.object({
  name: z.string().max(200).optional(),
  email: z.string().max(320).optional(),
  role: z.string().max(64).optional(),
  locale: z.enum(["en", "pt-BR", "es", "zh-CN"]).optional(),
  jobTitle: z.string().max(200).optional(),
  status: z.enum(["active", "inactive"]).optional(),
});

function rejectSuperAdminAssignment(
  actor: CmsUser,
  target: CmsUser | undefined,
  nextRole: string | undefined
): string | null {
  const actorIsSuper = actor.role === "super_admin";
  if (!actorIsSuper) {
    if (nextRole === "super_admin") {
      return "Only Super Admins can assign the Super Admin role";
    }
    if (target?.role === "super_admin") {
      return "Only Super Admins can edit Super Admin users";
    }
  }
  return null;
}

export async function GET(_request: Request, { params }: Params) {
  const auth = await cmsGuard("users", "view");
  if ("response" in auth) return auth.response;

  const { id } = await params;
  try {
    const users = await listCmsUsersDurable();
    const user = users.find((u) => u.id === id);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, user });
  } catch (error) {
    console.error("Failed to load user:", error);
    return NextResponse.json({ error: "Failed to load user" }, { status: 500 });
  }
}

export async function PATCH(request: Request, { params }: Params) {
  const auth = await cmsGuard("users", "edit");
  if ("response" in auth) return auth.response;

  const { id } = await params;
  try {
    const raw = await readBoundedJson(request, 16 * 1024);
    if (!raw.ok) {
      return NextResponse.json({ error: "Invalid request" }, { status: raw.status });
    }
    const parsed = patchSchema.safeParse(raw.body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }
    const body = parsed.data as Partial<{
      name: string;
      email: string;
      role: CmsRole;
      locale: CmsLocale;
      jobTitle: string;
      status: "active" | "inactive";
    }>;

    const users = await listCmsUsersDurable();
    const target = users.find((u) => u.id === id);
    if (!target) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (body.role !== undefined && (typeof body.role !== "string" || !isValidRoleId(body.role))) {
      return NextResponse.json({ error: "Invalid role" }, { status: 400 });
    }

    if (id === auth.user.id && body.role !== undefined && body.role !== target.role) {
      return NextResponse.json(
        { error: "You cannot change your own role" },
        { status: 403 }
      );
    }

    const forbidden = rejectSuperAdminAssignment(
      auth.user,
      target,
      body.role
    );
    if (forbidden) {
      return NextResponse.json({ error: forbidden }, { status: 403 });
    }

    // Non-super admins cannot change status of super admins either.
    if (
      auth.user.role !== "super_admin" &&
      target?.role === "super_admin" &&
      body.status !== undefined
    ) {
      return NextResponse.json(
        { error: "Only Super Admins can edit Super Admin users" },
        { status: 403 }
      );
    }

    if (
      target?.role === "super_admin" &&
      ((body.role !== undefined && body.role !== "super_admin") ||
        body.status === "inactive")
    ) {
      const otherActiveSuper = users.some(
        (u) =>
          u.id !== id &&
          u.role === "super_admin" &&
          u.status === "active"
      );
      if (!otherActiveSuper) {
        return NextResponse.json(
          { error: "Cannot remove or deactivate the last Super Admin" },
          { status: 400 }
        );
      }
    }

    const user = await updateCmsUserDurable(id, {
      name: body.name?.trim(),
      email: body.email?.trim().toLowerCase(),
      role: body.role,
      locale: body.locale,
      jobTitle: body.jobTitle?.trim(),
      status: body.status,
    });

    invalidateCachedSession(id);
    if (
      (body.role !== undefined && body.role !== target.role) ||
      (body.status !== undefined && body.status !== target.status)
    ) {
      await auditChange({
        user: auth.user,
        module: "users",
        entityType: "user",
        entityId: id,
        label: target.email,
        action: "update",
        before: { role: target.role, status: target.status },
        after: { role: user.role, status: user.status },
      });
    }
    return NextResponse.json({ ok: true, user });
  } catch (error) {
    console.error("Failed to update user:", error);
    return NextResponse.json({ error: "Failed to update user" }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  const auth = await cmsGuard("users", "delete");
  if ("response" in auth) return auth.response;

  const { id } = await params;
  if (id === auth.user.id) {
    return NextResponse.json(
      { error: "You cannot delete your own account" },
      { status: 400 }
    );
  }

  try {
    const users = await listCmsUsersDurable();
    const target = users.find((u) => u.id === id);
    if (!target) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (
      target.role === "super_admin" &&
      auth.user.role !== "super_admin"
    ) {
      return NextResponse.json(
        { error: "Only Super Admins can delete Super Admin users" },
        { status: 403 }
      );
    }
    if (target?.role === "super_admin") {
      const otherActiveSuper = users.some(
        (u) =>
          u.id !== id &&
          u.role === "super_admin" &&
          u.status === "active"
      );
      if (!otherActiveSuper) {
        return NextResponse.json(
          { error: "Cannot delete the last Super Admin" },
          { status: 400 }
        );
      }
    }

    await deleteCmsUserDurable(id);
    invalidateCachedSession(id);
    await auditChange({
      user: auth.user,
      module: "users",
      entityType: "user",
      entityId: id,
      label: target.email,
      action: "delete",
      details: `Deleted ${target.email} (${target.role})`,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Failed to delete user:", error);
    if (error instanceof UserDeleteError) {
      invalidateCachedSession(id);
      return NextResponse.json(
        {
          error:
            error.code === "revoked"
              ? "The account was deactivated and can no longer sign in, but it could not be fully deleted. No further action is needed to block access."
              : "The account could not be deleted and access could not be revoked. Deactivate it manually.",
          code: error.code,
        },
        { status: 500 }
      );
    }
    return NextResponse.json({ error: "Failed to delete user" }, { status: 500 });
  }
}
