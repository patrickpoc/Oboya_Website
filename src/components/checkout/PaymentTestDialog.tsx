"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";

/** Shown before redirecting to a gateway account that is still in test mode: nothing is charged or shipped. */
export function PaymentTestDialog({ open, onCancel, onConfirm }: { open: boolean; onCancel: () => void; onConfirm: () => void }) {
  const t = useTranslations("checkout.pay");
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <DialogContent overlayClassName="z-[120] bg-oboya-blue-dark/40 backdrop-blur-sm" className="z-[121] rounded-2xl bg-white p-6 sm:max-w-md">
        <DialogTitle className="font-display text-lg font-semibold text-oboya-blue-dark">{t("testTitle")}</DialogTitle>
        <DialogDescription className="text-sm leading-relaxed text-oboya-blue-dark/80">{t("testBody")}</DialogDescription>
        <DialogFooter>
          <Button type="button" autoFocus onClick={onCancel} className="bg-oboya-blue text-white hover:bg-oboya-blue/90">
            {t("testCancel")}
          </Button>
          <Button type="button" variant="outline" onClick={onConfirm}>
            {t("testContinue")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
