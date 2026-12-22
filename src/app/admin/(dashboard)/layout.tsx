import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { AdminShell } from "@/components/admin/layout/AdminShell";
import { AdminGateMessage } from "@/components/admin/layout/AdminGateMessage";
import {
  requireCmsAuth,
  requireCmsSession,
  requireSuperAdmin,
  type CmsAuthResult,
} from "@/lib/cms/server/require-cms-auth";
import {
  isAccessControlPath,
  moduleForAdminPath,
} from "@/lib/cms/admin-path-module";
import { isHostedRuntime } from "@/lib/security/runtime";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const headerStore = await headers();
  const headerPath = headerStore.get("x-admin-pathname");
  // Hosted: a missing path header means the proxy did not run, so fail closed.
  if (!headerPath && isHostedRuntime()) {
    return <AdminGateMessage kind="forbidden" />;
  }
  const pathname = headerPath ?? "/admin/dashboard";

  const resolve = async (): Promise<CmsAuthResult> => {
    if (isAccessControlPath(pathname)) return requireSuperAdmin();
    const adminModule = moduleForAdminPath(pathname);
    if (adminModule == null) return requireCmsSession();
    return requireCmsAuth({ module: adminModule, action: "view" });
  };

  const auth = await resolve();
  if (!auth.ok) {
    if (auth.status === 401) {
      redirect(`/admin/login?next=${encodeURIComponent(pathname)}`);
    }
    return <AdminGateMessage kind={auth.status === 503 ? "unavailable" : "forbidden"} />;
  }

  return <AdminShell user={auth.user}>{children}</AdminShell>;
}
