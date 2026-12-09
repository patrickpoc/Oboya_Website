"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/brand/Logo";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { safeAdminNext } from "@/lib/security/admin-next";
import { useAdminDocumentTitle } from "@/lib/cms/admin-document-title";
import { hardNavigate } from "@/lib/cms/hard-navigate";

type CasdoorLoginOptions = {
  enabled: boolean;
  signupUrl: string | null;
};

const CASDOOR_ERRORS = new Set([
  "casdoor_unavailable",
  "casdoor_denied",
  "casdoor_oauth_state",
  "casdoor_oauth_session",
  "casdoor_oauth_token",
  "casdoor_oauth_profile",
  "casdoor_pending",
  "casdoor_rejected",
  "casdoor_inactive",
  "casdoor_link_required",
  "casdoor_email_unverified",
  "casdoor_conflict",
  "casdoor_already_linked",
  "casdoor_domain_not_allowed",
  "casdoor_account_type_not_allowed",
  "casdoor_organization_not_allowed",
  "casdoor_failed",
  "customer_account",
]);

export function AdminLoginForm({
  casdoor = { enabled: false, signupUrl: null },
  signedOut = false,
}: {
  casdoor?: CasdoorLoginOptions;
  signedOut?: boolean;
}) {
  const t = useTranslations("admin.auth");
  const tCommon = useTranslations("admin.common");
  const tCasdoor = useTranslations("admin.casdoor");
  useAdminDocumentTitle(t("signInTitle"));
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(() => {
    const code = searchParams.get("error");
    if (code === "auth") return t("authFailed");
    if (code && CASDOOR_ERRORS.has(code)) return tCasdoor(`errors.${code}`);
    return null;
  });
  const [loading, setLoading] = useState(false);

  // The signed-out notice is a one-shot cookie set by the logout route.
  useEffect(() => {
    if (signedOut) document.cookie = "casdoor_signed_out=; Max-Age=0; path=/";
  }, [signedOut]);

  const handleCasdoorSignIn = () => {
    setLoading(true);
    localStorage.removeItem("oboya-admin-user");
    const next = safeAdminNext(searchParams.get("next"));
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full redirect into an API route, not a page
    window.location.href = `/api/auth/casdoor/login?next=${encodeURIComponent(next)}`;
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError(null);

    if (!isSupabaseConfigured()) {
      if (process.env.NODE_ENV !== "development") {
        setError(t("adminUnavailable"));
        setLoading(false);
        return;
      }
      window.location.href = safeAdminNext(searchParams.get("next"));
      return;
    }

    const supabase = createClient();

    // Drop any previous session before signing in as this account.
    await supabase.auth.signOut();
    localStorage.removeItem("oboya-admin-user");

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError) {
      setError(signInError.message);
      setLoading(false);
      return;
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    const mustChange =
      user?.user_metadata?.must_change_password === true ||
      user?.app_metadata?.must_change_password === true;

    if (mustChange) {
      hardNavigate("/admin/change-password");
      return;
    }

    const next = safeAdminNext(searchParams.get("next"));
    window.location.href = next;
  };

  if (!isSupabaseConfigured()) {
    if (process.env.NODE_ENV !== "development") {
      return (
        <Container className="flex min-h-screen items-center justify-center py-12">
          <p className="text-sm text-muted-foreground">{t("adminUnavailable")}</p>
        </Container>
      );
    }
    return (
      <Container className="flex min-h-screen items-center justify-center py-12">
        <div className="w-full max-w-sm rounded-2xl border border-border/60 bg-white p-6 shadow-[var(--shadow-card)]">
          <Logo className="mb-4 h-8 w-auto" href="/admin/dashboard" intl={false} />
          <h1 className="font-display text-xl font-semibold text-oboya-blue-dark">
            {t("oboyaAdmin")}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("mockDevNote")}
          </p>
          <Link
            href="/admin/dashboard"
            className={buttonVariants({ className: "mt-6 w-full rounded-full" })}
          >
            {t("openDashboard")}
          </Link>
        </div>
      </Container>
    );
  }

  return (
    <Container className="flex min-h-screen items-center justify-center py-12">
      <div className="w-full max-w-sm rounded-2xl border border-border/60 bg-white p-6 shadow-[var(--shadow-card)]">
        <Logo className="mb-4 h-8 w-auto" />
        <h1 className="font-display text-xl font-semibold text-oboya-blue-dark">
          {t("signInTitle")}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("signInSubtitle")}
        </p>

        {signedOut && !error && (
          <p className="mt-4 rounded-lg bg-oboya-soft-white px-3 py-2 text-sm text-oboya-blue-dark" role="status">
            {tCasdoor("signedOut")}
          </p>
        )}

        {casdoor.enabled && (
          <div className="mt-6 space-y-3">
            <Button
              type="button"
              variant="outline"
              className="w-full rounded-full"
              disabled={loading}
              onClick={handleCasdoorSignIn}
            >
              {tCasdoor("signIn")}
            </Button>
            <p className="text-xs text-muted-foreground">{tCasdoor("pendingNotice")}</p>
            {casdoor.signupUrl && (
              <a
                href={casdoor.signupUrl}
                className="block text-xs text-oboya-blue hover:underline"
                rel="noopener noreferrer"
              >
                {tCasdoor("signUp")}
              </a>
            )}
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              {tCasdoor("or")}
              <span className="h-px flex-1 bg-border" />
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">{tCommon("email")}</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">{tCommon("password")}</Label>
              <Link
                href="/admin/forgot-password"
                className="text-xs text-oboya-green hover:underline"
              >
                {t("forgotPassword")}
              </Link>
            </div>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </div>

          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}

          <Button type="submit" className="w-full rounded-full" disabled={loading}>
            {loading ? t("signingIn") : t("signIn")}
          </Button>
        </form>
      </div>
    </Container>
  );
}
