"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/brand/Logo";
import { Turnstile, TURNSTILE_SITE_KEY } from "@/components/account/auth/Turnstile";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { toast } from "sonner";
import { useAdminDocumentTitle } from "@/lib/cms/admin-document-title";

export default function ForgotPasswordPage() {
  const t = useTranslations("admin.auth");
  useAdminDocumentTitle(t("forgotTitle"));
  const tCommon = useTranslations("admin.common");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    if (!isSupabaseConfigured()) {
      toast.success(t("resetEmailMock"));
      setSent(true);
      setLoading(false);
      return;
    }

    if (TURNSTILE_SITE_KEY && !captchaToken) {
      toast.error(t("captchaRequired"));
      setLoading(false);
      return;
    }

    // Server route: forwards the Turnstile token to Supabase Auth CAPTCHA, rate limits, uniform answer (no enumeration).
    let status = 0;
    let body: { error?: string } = {};
    try {
      const res = await fetch("/api/cms/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email, ...(captchaToken ? { captchaToken } : {}) }),
      });
      status = res.status;
      body = await res.json().catch(() => ({}));
    } catch {
      /* generic error below */
    }

    setLoading(false);
    if (status !== 200) {
      toast.error(status === 429 ? t("rateLimited") : body.error === "captcha" ? t("captchaFailed") : t("genericError"));
      setCaptchaToken(null);
      setCaptchaKey((k) => k + 1);
      return;
    }
    setSent(true);
    toast.success(t("checkEmail"));
  };

  return (
    <Container className="flex min-h-screen items-center justify-center py-12">
      <div className="w-full max-w-sm rounded-2xl border border-border/60 bg-white p-6 shadow-[var(--shadow-card)]">
        <Logo className="mb-4 h-8 w-auto" />
        <h1 className="font-display text-xl font-semibold text-oboya-blue-dark">
          {t("forgotTitle")}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("forgotSubtitle")}
        </p>

        {sent ? (
          <p className="mt-6 text-sm text-oboya-green">
            {t("forgotSent")}
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">{tCommon("email")}</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <Turnstile action="admin-forgot" onToken={setCaptchaToken} resetKey={captchaKey} errorText={t("captchaFailed")} />
            <Button type="submit" className="w-full rounded-full" disabled={loading}>
              {loading ? t("sending") : t("sendResetLink")}
            </Button>
          </form>
        )}

        <Link
          href="/admin/login"
          className="mt-4 block text-center text-sm text-oboya-green hover:underline"
        >
          {t("backToLogin")}
        </Link>
      </div>
    </Container>
  );
}
