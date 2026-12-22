import { toast } from "sonner";

export function showStaleDocumentToast(message: string, reloadLabel: string) {
  toast.error(message, {
    duration: Infinity,
    action: { label: reloadLabel, onClick: () => window.location.reload() },
  });
}
