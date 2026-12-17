export type PaymentGateway = "mercadopago" | "stripe";

export type AttemptStatus =
  | "created"
  | "redirected"
  | "pending"
  | "approved"
  | "rejected"
  | "expired"
  | "cancelled"
  | "refunded"
  | "partially_refunded"
  | "charged_back"
  | "in_mediation";

export type PaymentAccount = {
  id: string;
  slug: string;
  gateway: PaymentGateway;
  countryCode: string;
  currency: string;
  legalEntityName: string;
  isDefault: boolean;
  isMixedCartAccount: boolean;
  enabled: boolean;
  environment: "test" | "live";
  secretRef: string;
  statementDescriptor: string;
  settings: AccountSettings;
  /** Env credentials present (never the values). */
  configured: boolean;
};

export type AccountSettings = {
  installments_max?: number;
  excluded_payment_types?: string[];
  preference_expiration_minutes?: number;
  boleto_expiration_days?: number;
  pix_expiration_minutes?: number;
};

export type SkuRoute = {
  accountId: string;
  matchType: "sku" | "product" | "variant";
  matchValue: string;
  priority: number;
};

/** Minimal line shape shared by the client cart and the server-validated lines. */
export type PayableLine = {
  productId: string;
  variantId?: string | null;
  sku: string;
  name?: string;
  quantity: number;
  sample?: boolean;
  saleMode: "stock" | "quote";
  unitPrice: number | null;
};

/** `testMode`: the default account for this market is not live (purchases are not charged). */
export type PublicGateway = { country: string; currency: string; testMode?: boolean };

export type IneligibleReason =
  | "quote_in_cart"
  | "sample_in_cart"
  | "unpriced_line"
  | "market_not_supported"
  | "currency_mismatch"
  | "disabled";

export type PaymentEligibility = { eligible: true } | { eligible: false; reason: IneligibleReason };

export type EntityAllocation = {
  accountSlug: string;
  legalEntityName: string;
  amount: number;
  percent: number;
  skus: string[];
};

/** Snapshot stored in payment_attempts.allocation (per legal entity that owns the SKUs). */
export type CartAllocation = {
  payeeAccountSlug: string;
  currency: string;
  total: number;
  mixed: boolean;
  entities: EntityAllocation[];
};
