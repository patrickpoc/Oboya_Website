import { SiteLayout } from "@/components/layouts/SiteLayout";
import { Container } from "@/components/ui/container";
import { ShopHeader } from "@/components/shop/header/ShopHeader";
import { ShopOverlays } from "@/components/shop/ShopOverlays";
import { AccountNav } from "@/components/account/AccountNav";
import { ReconsentBanner } from "@/components/account/privacy/ReconsentBanner";

/** Site navbar + shop header + account navigation (sidebar from `lg`, chips below). */
export function AccountShell({ children, reconsentVersion }: { children: React.ReactNode; reconsentVersion?: string }) {
  return (
    <SiteLayout>
      <ShopHeader />
      {reconsentVersion ? <ReconsentBanner version={reconsentVersion} /> : null}
      <div className="bg-oboya-soft-white">
        <Container size="wide" className="py-4 md:py-8">
          <div className="grid gap-4 lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-8">
            <AccountNav />
            <div className="min-w-0">{children}</div>
          </div>
        </Container>
      </div>
      <ShopOverlays />
    </SiteLayout>
  );
}
