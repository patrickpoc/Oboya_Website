import { NextResponse } from "next/server";
import { clearMustChangePassword } from "@/lib/cms/server/users.server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getCmsUsers, saveCmsUser } from "@/lib/cms/repositories/users-repository";
import { isHostedRuntime } from "@/lib/security/runtime";
import { captchaTokenFor, isCaptchaError } from "@/lib/security/auth-captcha.server";
import { authRateLimited } from "@/lib/security/auth-rate-limit.server";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      password?: string;
      currentPassword?: string;
      captchaToken?: string;
    };
    const password = body.password?.trim() ?? "";
    const currentPassword = body.currentPassword?.trim() ?? "";

    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters" },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured()) {
      if (isHostedRuntime()) {
        return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
      }
      const me = getCmsUsers()[0];
      if (me) {
        saveCmsUser({
          ...me,
          mustChangePassword: false,
          updatedAt: new Date().toISOString(),
        });
      }
      return NextResponse.json({ ok: true });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // An account created by Casdoor sign-in has no password to confirm until
    // it sets its first one; every other account must prove the current one.
    // Only app_metadata (service-role written) is trusted: user_metadata can
    // be edited by the user through supabase.auth.updateUser.
    const firstPassword =
      user.app_metadata?.casdoor_created === true && user.app_metadata?.has_password !== true;

    if (!firstPassword) {
      if (!currentPassword) {
        return NextResponse.json(
          { error: "Current password is required" },
          { status: 400 }
        );
      }

      // The current-password check is a password grant: Supabase Auth CAPTCHA requires a Turnstile token.
      const captcha = captchaTokenFor(body.captchaToken);
      if (!captcha.ok) {
        return NextResponse.json({ error: "captcha" }, { status: 400 });
      }
      if (await authRateLimited("cms-change-password-user", user.id, 5, 10 * 60_000)) {
        return NextResponse.json({ error: "Too many attempts" }, { status: 429 });
      }
      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: currentPassword,
        options: { captchaToken: captcha.token },
      });
      if (isCaptchaError(verifyError)) {
        return NextResponse.json({ error: "captcha" }, { status: 400 });
      }
      if (verifyError) {
        return NextResponse.json(
          { error: "Current password is incorrect" },
          { status: 400 }
        );
      }
    }

    const { error } = await supabase.auth.updateUser({
      password,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    await clearMustChangePassword(user.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Failed to change password:", error);
    return NextResponse.json({ error: "Failed to change password" }, { status: 500 });
  }
}
