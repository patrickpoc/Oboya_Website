"use client";

import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { Dialog, DialogContent, DialogClose, DialogTitle } from "@/components/ui/dialog";
import { LoginFlow, type LoginFlags } from "@/components/account/auth/LoginFlow";
import { AuthTransitionOverlay } from "@/components/account/auth/AuthTransitionOverlay";
import { refreshAccountSummary } from "@/hooks/useAccountSummary";

const NO_FLAGS: LoginFlags = { password: false, google: false, microsoft: false };

/** Centered login modal; keeps the current page (and cart) in place. */
export function LoginDialog({ open, onClose, next }: { open: boolean; onClose: () => void; next: string }) {
  const t = useTranslations("account");
  const tShop = useTranslations("shop");
  const router = useRouter();
  const [flags, setFlags] = useState<LoginFlags | null>(null);

  useEffect(() => {
    if (!open || flags) return;
    let alive = true;
    fetch("/api/account/auth/flags", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : NO_FLAGS))
      .catch(() => NO_FLAGS)
      .then((f) => alive && setFlags({ ...NO_FLAGS, ...f }));
    return () => {
      alive = false;
    };
  }, [open, flags]);

  return (
    <>
    <AuthTransitionOverlay />
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        showCloseButton={false}
        overlayClassName="z-[120] bg-oboya-blue-dark/40 backdrop-blur-sm"
        // Centered popup on every width: height follows the content, equal space above and below.
        className="z-[121] top-1/2 bottom-auto block max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-[calc(100%-2rem)] max-w-[440px] -translate-y-1/2 overflow-y-auto overscroll-contain px-6 py-10 sm:max-h-[min(90dvh,48rem)] sm:w-full sm:px-8 sm:py-10"
      >
        <DialogTitle className="sr-only">{t("login.title")}</DialogTitle>
        <DialogClose
          aria-label={tShop("header.close")}
          className="absolute top-1 right-1 flex size-11 items-center justify-center rounded-full text-oboya-blue-dark hover:bg-oboya-soft-white focus-visible:ring-2 focus-visible:ring-oboya-blue/40 focus-visible:outline-none"
        >
          <X className="size-5" aria-hidden />
        </DialogClose>
        {flags ? (
          <LoginFlow
            next={next}
            initialStaffError={false}
            flags={flags}
            headingAs="h2"
            bare
            onDone={() => {
              onClose();
              void refreshAccountSummary();
              router.refresh();
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
    </>
  );
}
