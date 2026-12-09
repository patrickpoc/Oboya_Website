import { NextResponse } from "next/server";
import {
  createCmsUserDurable,
  listCmsUsersDurable,
} from "@/lib/cms/server/users.server";
import { isCustomerEmail } from "@/lib/cms/server/account-identity.server";
import { cmsGuard } from "@/lib/cms/server/require-cms-auth";
import { isValidRoleId } from "@/lib/cms/permissions/access-types";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import type { CmsLocale, CmsRole } from "@/lib/cms/types";

export async function GET() {
  const auth = await cmsGuard("users", "view");
  if ("response" in auth) return auth.response;

  try {
    const users = await listCmsUsersDurable();
    return NextResponse.json({
      ok: true,
      users,
    });
  } catch (error) {
    console.error("Failed to list users:", error);
    return NextResponse.json({ error: "Failed to list users" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await cmsGuard("users", "create");
  if ("response" in auth) return auth.response;

  try {
    const body = (await request.json()) as {
      email?: string;
      name?: string;
      role?: CmsRole;
      locale?: CmsLocale;
      jobTitle?: string;
      status?: "active" | "inactive";
    };

    if (!body.email?.trim() || !body.name?.trim() || !body.role) {
      return NextResponse.json(
        { error: "Name, email and role are required" },
        { status: 400 }
      );
    }

    if (typeof body.role !== "string" || !isValidRoleId(body.role)) {
      return NextResponse.json({ error: "Invalid role" }, { status: 400 });
    }

    if (
      body.role === "super_admin" &&
      auth.user.role !== "super_admin"
    ) {
      return NextResponse.json(
        { error: "Only Super Admins can assign the Super Admin role" },
        { status: 403 }
      );
    }

    // Shop customers and staff never share an e-mail (plan 2.2).
    if (isSupabaseConfigured() && (await isCustomerEmail(body.email))) {
      return NextResponse.json(
        { error: "customer_account", code: "customer_account" },
        { status: 409 }
      );
    }

    const { user, temporaryPassword } = await createCmsUserDurable({
      email: body.email.trim().toLowerCase(),
      name: body.name.trim(),
      role: body.role,
      locale: body.locale,
      jobTitle: body.jobTitle?.trim(),
      status: body.status,
    });

    return NextResponse.json({
      ok: true,
      user,
      temporaryPassword,
    });
  } catch (error) {
    console.error("Failed to create user:", error);
    return NextResponse.json({ error: "Failed to create user" }, { status: 500 });
  }
}
