"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Password input with a show/hide toggle. `autoComplete` must be current-password or new-password. */
export function PasswordField({
  id, label, value, onChange, autoComplete, autoFocus, children,
}: {
  id: string; label: string; value: string; onChange: (v: string) => void;
  autoComplete: "current-password" | "new-password"; autoFocus?: boolean; children?: React.ReactNode;
}) {
  const t = useTranslations("account.login");
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id} type={shown ? "text" : "password"} autoComplete={autoComplete} autoFocus={autoFocus} required
          autoCapitalize="none" spellCheck={false}
          value={value} onChange={(e) => onChange(e.target.value)} className="h-11 rounded-lg bg-white px-3 pr-12 text-base"
        />
        <button
          type="button" aria-pressed={shown} aria-label={shown ? t("hidePassword") : t("showPassword")}
          onClick={() => setShown((s) => !s)}
          className="absolute top-0 right-0 flex size-11 items-center justify-center rounded-lg text-oboya-blue-dark/70 hover:text-oboya-blue focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none"
        >
          <Icon className="size-5" aria-hidden />
        </button>
      </div>
      {children}
    </div>
  );
}
