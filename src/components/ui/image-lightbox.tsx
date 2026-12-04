"use client"

import { useTranslations } from "next-intl"
import { XIcon } from "lucide-react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"

import { Dialog, DialogOverlay, DialogPortal, DialogTitle } from "@/components/ui/dialog"

interface ImageLightboxProps {
  src: string | null
  alt?: string
  onClose: () => void
}

/** Full-size image viewer. Esc, backdrop click and the close button dismiss it; focus returns to the opener. */
export function ImageLightbox({ src, alt = "", onClose }: ImageLightboxProps) {
  const t = useTranslations("shop")
  return (
    <Dialog open={Boolean(src)} onOpenChange={(open) => !open && onClose()}>
      <DialogPortal>
        <DialogOverlay className="bg-oboya-blue-dark/80" />
        <DialogPrimitive.Popup
          className="fixed top-1/2 left-1/2 z-[70] flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2 outline-none"
          onClick={onClose}
        >
          <DialogTitle className="sr-only">{alt || t("expandImage")}</DialogTitle>
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element -- arbitrary CMS image URL
            <img
              src={src}
              alt={alt}
              className="max-h-[90vh] max-w-[90vw] object-contain"
              onClick={(event) => event.stopPropagation()}
            />
          ) : null}
          {alt ? <p className="max-w-[90vw] text-center text-sm text-white">{alt}</p> : null}
          <DialogPrimitive.Close
            aria-label={t("close")}
            className="fixed top-4 right-4 rounded-full bg-white/90 p-2 text-oboya-blue-dark hover:bg-white"
          >
            <XIcon className="size-5" />
          </DialogPrimitive.Close>
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  )
}
