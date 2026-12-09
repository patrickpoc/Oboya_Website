"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { accountCallbackUrl, OAUTH_PROVIDERS, type OAuthProviderKey } from "@/lib/account/oauth";

const BTN = "h-11 w-full rounded-full border border-input bg-white text-oboya-blue-dark hover:bg-oboya-soft-white";

/** Renders only providers enabled by the server flags (passed as props). */
export function OAuthButtons({ flags, next }: { flags: { google: boolean; microsoft: boolean }; next: string }) {
  const t = useTranslations("account.login");
  const locale = useLocale();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const providers = (["google", "microsoft"] as const).filter((p) => flags[p]);
  if (providers.length === 0) return null;

  async function start(key: OAuthProviderKey) {
    setError(false);
    setBusy(true);
    const { error: err } = await createClient().auth.signInWithOAuth({
      provider: OAUTH_PROVIDERS[key],
      options: {
        redirectTo: accountCallbackUrl(window.location.origin, next, locale),
        ...(key === "microsoft" ? { scopes: "email" } : {}),
      },
    });
    if (err) {
      setError(true);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      {providers.map((p) => (
        <Button key={p} type="button" variant="outline" disabled={busy} onClick={() => void start(p)} className={BTN}>
          {t(`oauth.${p}`)}
        </Button>
      ))}
      {error && <p role="alert" className="text-sm font-medium text-oboya-orange">{t("oauth.error")}</p>}
    </div>
  );
}
