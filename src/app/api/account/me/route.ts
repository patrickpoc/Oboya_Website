import { accountFail, accountJson } from "@/lib/account/api.server";
import { getAccountAuthFlags } from "@/lib/account/authFlags.server";
import { pickActiveMembership } from "@/lib/account/checkout.server";
import { profileCompleteness } from "@/lib/account/countries";
import { requireCustomerApi } from "@/lib/account/dal.server";
import { countActionNeeded } from "@/lib/account/orders.server";
import type { CustomerAddress, CustomerCompany } from "@/lib/account/types";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isSupabaseConfigured()) return accountFail("unavailable", 503);
  const auth = await requireCustomerApi();
  const authFlags = getAccountAuthFlags();
  // Anonymous visitors are the normal case on every shop page: answer 200 (no console 401) with public flags only.
  if (!auth.ok && auth.status === 401) return accountJson({ signedIn: false, authFlags });
  if (!auth.ok) return accountFail(auth.error, auth.status, { authFlags });

  const supabase = await createClient();
  const member = await pickActiveMembership(supabase, auth.user.id);
  const company: CustomerCompany | null = member?.company ?? null;

  let addresses: Pick<CustomerAddress, "kind" | "line1" | "city" | "stateCode" | "postalCode" | "district" | "countryCode">[] = [];
  if (company) {
    const { data: rows } = await supabase
      .from("customer_addresses")
      .select("kind,line1,city,state_code,postal_code,district,country_code")
      .eq("company_id", company.id);
    addresses = (rows ?? []).map((r) => ({
      kind: r.kind, line1: r.line1, city: r.city, stateCode: r.state_code, postalCode: r.postal_code,
      district: r.district, countryCode: r.country_code,
    }));
  }

  const counts = await countActionNeeded().catch(() => ({ actionNeeded: 0, quoted: 0, unreadMessages: 0 }));

  return accountJson({
    email: auth.user.email ?? null,
    profile: auth.profile,
    company,
    role: member?.role ?? null,
    completeness: profileCompleteness(auth.profile, company, addresses),
    actionNeeded: counts.actionNeeded,
    counts,
    hasPassword: auth.user.app_metadata?.has_password === true,
    authFlags,
  });
}
