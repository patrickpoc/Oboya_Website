import type { Metadata } from "next";
import "@/app/globals.css";
import { fontVariables } from "@/lib/fonts";
import { cn } from "@/lib/utils";
import { Toaster } from "sonner";
import { AdminIntlProvider } from "@/contexts/AdminLocaleContext";
import { ConditionalAnalytics } from "@/components/privacy/ConditionalAnalytics";
import { CookieConsentBanner } from "@/components/privacy/CookieConsentBanner";
import { COOKIE_CONSENT_PREPAINT_SCRIPT } from "@/lib/privacy/cookie-consent";

export const metadata: Metadata = {
  title: {
    default: "Admin | Oboya Horticulture",
    template: "%s | Oboya Admin",
  },
  description: "Oboya Horticulture content and marketplace admin",
  robots: { index: false, follow: false },
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={cn(fontVariables, "h-full scroll-smooth")}>
      <body className="min-h-full bg-background font-body text-foreground antialiased">
        <script dangerouslySetInnerHTML={{ __html: COOKIE_CONSENT_PREPAINT_SCRIPT }} />
        <AdminIntlProvider>
          {children}
          <CookieConsentBanner />
          <Toaster position="top-right" richColors />
        </AdminIntlProvider>
        <ConditionalAnalytics />
      </body>
    </html>
  );
}
