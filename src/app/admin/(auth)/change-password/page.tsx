"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/brand/Logo";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { useAdminDocumentTitle } from "@/lib/cms/admin-document-title";
import { hardNavigate } from "@/lib/cms/hard-navigate";
import { Turnstile, TURNSTILE_SITE_KEY } from "@/components/account/auth/Turnstile";

export default function ChangePasswordPage() {
  const t = useTranslations("admin.auth");
  const tCommon = useTranslations("admin.common");
  useAdminDocumentTitle(t("changeTitle"));
  const [password, setPassword] = useState("");
  const [current, setCurrent] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError(t("passwordMinLength"));
      return;
    }
    if (password !== confirm) {
      setError(t("passwordsDoNotMatch"));
      return;
    }

    if (TURNSTILE_SITE_KEY && !captchaToken && current) {
      setError(t("captchaRequired"));
      return;
    }
    setLoading(true);

    try {
      if (!isSupabaseConfigured()) {
        hardNavigate("/admin/dashboard");
        return;
      }

      const res = await fetch("/api/cms/me/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, currentPassword: current, ...(captchaToken ? { captchaToken } : {}) }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error === "captcha" ? t("captchaFailed") : data.error || t("updatePasswordFailed"));
        setCaptchaToken(null);
        setCaptchaKey((k) => k + 1);
        setLoading(false);
        return;
      }

      // Ensure JWT metadata is refreshed before hitting middleware.
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      await supabase.auth.refreshSession();
      localStorage.removeItem("oboya-admin-user");

      hardNavigate("/admin/dashboard");
    } catch {
      setError(t("updatePasswordFailed"));
      setLoading(false);
    }
  };

  return (
    <Container className="flex min-h-screen items-center justify-center py-12">
      <div className="w-full max-w-sm rounded-2xl border border-border/60 bg-white p-6 shadow-[var(--shadow-card)]">
        <Logo className="mb-4 h-8 w-auto" intl={false} />
        <h1 className="font-display text-xl font-semibold text-oboya-blue-dark">
          {t("changeTitle")}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("changeSubtitle")}
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="current">{t("currentPassword")}</Label>
            <Input
              id="current"
              type="password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              required
              autoComplete="current-password"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">{t("newPassword")}</Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="confirm">{t("confirmPassword")}</Label>
            <Input
              id="confirm"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
            />
          </div>

          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}

          <Turnstile action="admin-password" onToken={setCaptchaToken} resetKey={captchaKey} errorText={t("captchaFailed")} />
          <Button type="submit" className="w-full rounded-full" disabled={loading}>
            {loading ? tCommon("saving") : t("savePasswordContinue")}
          </Button>
        </form>
      </div>
    </Container>
  );
}
