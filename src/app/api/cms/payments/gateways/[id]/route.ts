import { getGatewayEnvironment, patchGatewayAccount } from "@/lib/cms/payments/gateways.server";
import { json, paymentsRoute } from "@/lib/cms/payments/route.server";
import { parseAccountPatch, patchNeedsSuperAdmin } from "@/lib/cms/payments/validation";
import { auditChange } from "@/lib/cms/server/audit-logs.server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Settings only (never credentials: those live in env vars). */
export const PATCH = paymentsRoute("edit", async ({ params, request, user }) => {
  const parsed = parseAccountPatch(await request.json().catch(() => null));
  if (!parsed.ok) return json({ error: parsed.error }, { status: 400 });
  if (user.role !== "super_admin" && patchNeedsSuperAdmin(parsed.value, await getGatewayEnvironment(params.id))) {
    return json({ error: "Only Super Admins can switch an account to live or enable a live account" }, { status: 403 });
  }
  const { before, after } = await patchGatewayAccount(params.id, parsed.value);
  await auditChange({
    user, module: "payments", entityType: "payment_gateway_account", entityId: after.id, label: after.slug,
    action: "update", before: pick(before), after: pick(after),
  });
  return json({ ok: true });
});

const pick = (a: Awaited<ReturnType<typeof patchGatewayAccount>>["after"]) => ({
  enabled: a.enabled, environment: a.environment, statementDescriptor: a.statementDescriptor, legalEntityName: a.legalEntityName,
  taxId: a.taxId, isDefault: a.isDefault, isMixedCartAccount: a.isMixedCartAccount, settings: a.settings,
});
