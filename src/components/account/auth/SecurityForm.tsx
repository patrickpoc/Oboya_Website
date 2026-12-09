"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PASSWORD_MIN_LENGTH } from "@/lib/account/password-rules";

export function SecurityForm() {
  const t = useTranslations("account");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function submit() {
    setError(null);
    setSaved(false);
    if ([...password].length < PASSWORD_MIN_LENGTH) return setError(t("password.errors.tooShort", { min: PASSWORD_MIN_LENGTH }));
    setBusy(true);
    try {
      const res = await fetch("/api/account/auth/password/change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; reason?: string };
      if (res.ok) {
        setPassword("");
        return setSaved(true);
      }
      if (res.status === 429) return setError(t("password.errors.rateLimited"));
      if (body.error === "weakPassword") {
        return setError(body.reason === "breached" ? t("password.errors.breached") : body.reason === "tooLong" ? t("password.errors.tooLong") : t("password.errors.tooShort", { min: PASSWORD_MIN_LENGTH }));
      }
      setError(t("password.errors.generic"));
    } catch {
      setError(t("password.errors.generic"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div className="space-y-1.5">
        <Label htmlFor="sec-password">{t("password.newPassword")}</Label>
        <Input id="sec-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-11 rounded-lg bg-white px-3 text-base" />
        <p className="text-xs text-oboya-blue-dark/60">{t("password.hint", { min: PASSWORD_MIN_LENGTH })}</p>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-oboya-orange">{error}</p>}
      {saved && <p role="status" className="text-sm font-medium text-oboya-green">{t("security.saved")}</p>}
      <Button type="submit" disabled={busy} className="h-11 w-full rounded-full bg-oboya-blue text-white hover:bg-oboya-blue/90">
        {busy ? t("security.saving") : t("security.save")}
      </Button>
    </form>
  );
}
