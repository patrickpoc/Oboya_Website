import { NextResponse } from "next/server";
import {
  getOrCreateProfileForAuthUser,
  profileToCmsUser,
  updateOwnProfileDurable,
} from "@/lib/cms/server/users.server";
import { createClient } from "@/lib/supabase/server";
import {
  createServiceClient,
  isServiceRoleConfigured,
} from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCmsUsers } from "@/lib/cms/repositories/users-repository";
import type { CmsLocale } from "@/lib/cms/types";
import { isHostedRuntime } from "@/lib/security/runtime";

export async function GET() {
  try {
    if (!isSupabaseConfigured()) {
      if (isHostedRuntime()) {
        return NextResponse.json(
          { error: "Service unavailable" },
          { status: 503 }
        );
      }
      const user = getCmsUsers()[0];
      if (!user) {
        return NextResponse.json({ error: "No user" }, { status: 404 });
      }
      return NextResponse.json({ ok: true, user });
    }

    const supabase = await createClient();
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser();
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let user = null;

    // Prefer service-role read so we always get THIS auth user's profile.
    // A read error is not "no row": it goes to the outer catch (500), never to provisioning.
    if (isServiceRoleConfigured()) {
      const admin = createServiceClient();
      const { data, error } = await admin
        .from("cms_user_profiles")
        .select("*")
        .eq("id", authUser.id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (data) {
        user = profileToCmsUser(
          data as Parameters<typeof profileToCmsUser>[0],
          authUser.email ?? ""
        );
      }
    }

    if (!user) {
      user = await getOrCreateProfileForAuthUser(
        authUser.id,
        authUser.email ?? "",
        authUser.app_metadata?.account_type
      );
    }

    if (!user) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    // Always trust Auth email for the session identity.
    user = {
      ...user,
      id: authUser.id,
      email: authUser.email ?? user.email,
    };

    const mustChange =
      authUser.app_metadata?.must_change_password === true ||
      authUser.user_metadata?.must_change_password === true ||
      user.mustChangePassword === true;

    return NextResponse.json({
      ok: true,
      user: { ...user, mustChangePassword: mustChange },
    });
  } catch (error) {
    console.error("Failed to load profile:", error);
    return NextResponse.json({ error: "Failed to load profile" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as Partial<{
      name: string;
      jobTitle: string;
      locale: CmsLocale;
    }>;

    const user = await updateOwnProfileDurable({
      name: body.name?.trim(),
      jobTitle: body.jobTitle?.trim(),
      locale: body.locale,
    });

    return NextResponse.json({ ok: true, user });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update profile";
    const status = message === "Unauthorized" ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
