"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { htmlWouldBeStripped } from "@/lib/cms/html-strip-warning";
import { sanitizeRichHtml } from "@/lib/cms/sanitize-rich-html.client";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  value: string;
  state: "loading" | "ready" | "error";
  onChange: (next: string) => void;
};

/** Long description editor for the bulk table: raw HTML plus a sanitized preview. */
export function BulkDescriptionDialog({ open, onOpenChange, title, value, state, onChange }: Props) {
  const t = useTranslations("admin.products.bulk");
  const tCommon = useTranslations("admin.common");
  const stripped = htmlWouldBeStripped(value);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t("descriptionDialogHint")}</DialogDescription>
        </DialogHeader>
        <Textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={state !== "ready"}
          rows={10}
          className="font-mono text-xs"
          aria-label={title}
        />
        {state === "loading" ? (
          <p className="text-xs text-muted-foreground">{t("descriptionLoading")}</p>
        ) : null}
        {state === "error" ? (
          <p role="alert" className="text-xs text-oboya-orange">
            {t("descriptionLoadFailed")}
          </p>
        ) : null}
        {stripped ? (
          <p role="alert" className="text-xs text-oboya-yellow-dark">
            {t("descriptionStripped")}
          </p>
        ) : null}
        <div>
          <p className="mb-1 text-xs font-medium text-oboya-blue-dark">{t("descriptionPreview")}</p>
          <div
            className="max-h-60 overflow-y-auto rounded-lg border border-border/60 bg-white p-3 text-sm"
            // Sanitized with the same allowlist the server applies on save.
            dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(value) }}
          />
        </div>
        <DialogFooter>
          <Button type="button" className="rounded-full" onClick={() => onOpenChange(false)}>
            {tCommon("close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
