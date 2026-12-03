import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { AdminLoginForm } from "@/components/admin/auth/AdminLoginForm";
import { getCasdoorConfig, isCasdoorConfigured } from "@/lib/auth/casdoor/config";

export const metadata: Metadata = {
  title: "Sign in",
};

export default async function AdminLoginPage() {
  const casdoorEnabled = isCasdoorConfigured();
  // Set by /api/auth/casdoor/logout: Casdoor's post-logout URL must stay query-free.
  const signedOut = (await cookies()).get("casdoor_signed_out")?.value === "1";

  return (
    <Suspense fallback={null}>
      <AdminLoginForm
        casdoor={{
          enabled: casdoorEnabled,
          signupUrl: casdoorEnabled ? getCasdoorConfig().signupUrl || null : null,
        }}
        signedOut={signedOut}
      />
    </Suspense>
  );
}
