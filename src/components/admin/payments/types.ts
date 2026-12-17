export type GatewayAccount = {
  id: string; slug: string; gateway: "mercadopago" | "stripe"; countryCode: string; currency: string;
  legalEntityName: string; taxId: string; isDefault: boolean; isMixedCartAccount: boolean; enabled: boolean;
  environment: "test" | "live"; statementDescriptor: string; settings: Record<string, unknown>;
  supportedMethods: Array<{ id: string; name: string; type: string }>;
  credentials: { accessToken: boolean; webhookSecret: boolean; configured: boolean };
  webhookUrl: string | null; webhookPath: string;
  lastWebhookAt: string | null; lastWebhookType: string | null;
  lastHealthAt: string | null; lastHealthOk: boolean | null; lastHealthError: string | null;
};

export type SkuRoute = {
  id: string; accountId: string; matchType: "sku" | "product" | "variant"; matchValue: string;
  priority: number; notes: string | null; label: string | null;
};

export async function sendJson(url: string, method: string, body?: unknown) {
  try {
    const res = await fetch(url, {
      method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: { error: "network" } as Record<string, unknown> };
  }
}
