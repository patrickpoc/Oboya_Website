/** Shared account types. Mirrors supabase/migrations/202612090*_customer_*.sql. */
import type { OrderPayment } from "@/lib/account/payment";

export type AccountType = "company" | "individual";
export type CompanyMemberRole = "owner" | "admin" | "buyer" | "viewer";
export type TaxIdType = "cnpj" | "cpf" | "ein" | "vat" | "uscc" | "rfc" | "other";
export type AddressKind = "billing" | "shipping" | "both";

export const ORDER_STATUSES = [
  "submitted", "under_review", "quoted", "revision_requested", "accepted", "declined",
  "expired", "cancelled", "in_production", "shipped", "delivered", "closed", "awaiting_payment", "paid",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type CustomerActionKind = "cancel" | "request_revision" | "accept" | "decline";
export type StaffActionKind =
  | "start_review" | "cancel" | "expire" | "start_production" | "ship" | "deliver" | "close";
export type OrderActor = "customer" | "staff";

export type InboxStatus = "new" | "in_progress" | "replied" | "converted" | "archived";

export type CustomerProfile = {
  id: string;
  countryCode: string;
  fullName: string | null;
  phoneE164: string | null;
  jobTitle: string | null;
  locale: "en" | "pt-BR" | "es" | "zh-CN";
  status: "active" | "disabled" | "deleted";
  notifyOrderUpdates: boolean;
  notifyMessages: boolean;
  marketingOptIn: boolean;
};

export type CustomerCompany = {
  id: string;
  accountType: AccountType;
  legalName: string;
  tradeName: string | null;
  countryCode: string;
  taxId: string | null;
  taxIdType: TaxIdType | null;
  taxIdLabel: string | null;
  registration: Record<string, string>;
  website: string | null;
  phoneE164: string | null;
  defaultCurrency: string | null;
  status: "active" | "blocked";
  completedAt: string | null;
};

export type CustomerAddress = {
  id: string;
  companyId: string;
  label: string | null;
  kind: AddressKind;
  recipientName: string | null;
  line1: string;
  line2: string | null;
  district: string | null;
  city: string;
  stateCode: string | null;
  postalCode: string | null;
  countryCode: string;
  phoneE164: string | null;
  isDefaultBilling: boolean;
  isDefaultShipping: boolean;
};

export type TeamMember = {
  userId: string;
  name: string | null;
  /** Only for owner/admin viewers. */
  email: string | null;
  role: CompanyMemberRole;
  isSelf: boolean;
  since: string;
};

export type TeamInvite = { id: string; email: string; role: CompanyMemberRole; expiresAt: string; createdAt: string; expired: boolean };

/** Reference to a profile field still missing for the country (i18n key suffix / `?focus=` value). */
export type FieldRef =
  | "country" | "fullName" | "phone" | "accountType" | "legalName" | "billingAddress"
  | `document:${string}`;

export type Completeness = { complete: boolean; missing: FieldRef[] };

/* ----------------------------------------------------------------------------
 * Orders (customer-facing DTOs; mirrors supabase/migrations/2026120902_customer_orders.sql)
 * ------------------------------------------------------------------------- */

export type OrderItem = {
  id: string;
  position: number;
  /** Product identity: id === sku. */
  sku: string;
  name: string;
  quantity: number;
  unit: string | null;
  unitPrice: number | null;
  currency: string | null;
  productId: string | null;
  variantId: string | null;
  image: string | null;
};

export type QuoteLine = {
  sku?: string;
  name?: string;
  quantity?: number;
  unitPrice?: number | null;
  total?: number | null;
};

export type QuoteVersionStatus = "published" | "superseded" | "accepted" | "declined" | "expired";

export type QuoteVersion = {
  id: string;
  version: number;
  status: QuoteVersionStatus;
  currency: string | null;
  lines: QuoteLine[];
  total: number | null;
  customerNote: string | null;
  validUntil: string | null;
  hasDocument: boolean;
  publishedByLabel: string | null;
  publishedAt: string | null;
};

export type OrderEvent = {
  id: string;
  kind: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus | null;
  actorType: "customer" | "staff" | "system";
  /** Display name (salesperson / customer); never an e-mail. */
  actorLabel: string | null;
  meta: Record<string, unknown>;
  createdAt: string;
};

export type OrderMessage = {
  id: string;
  authorType: "customer" | "staff";
  authorLabel: string | null;
  body: string;
  readByCustomerAt: string | null;
  createdAt: string;
};

export type OrderSummary = {
  id: string;
  reference: string;
  status: OrderStatus;
  countryCode: string;
  currency: string | null;
  itemCount: number;
  quoteValidUntil: string | null;
  currentQuoteVersion: number;
  unreadMessages: number;
  createdAt: string;
  updatedAt: string;
};

export type OrderDetail = OrderSummary & {
  companyId: string;
  notes: string | null;
  assigneeName: string | null;
  acceptedAt: string | null;
  closedAt: string | null;
  items: OrderItem[];
  versions: QuoteVersion[];
  events: OrderEvent[];
  messages: OrderMessage[];
  /** Online payment data (null for plain quote requests). */
  payment: OrderPayment | null;
  /** Caller may act (role >= buyer). */
  canAct: boolean;
};

/** Read-only projection of a legacy quote submission linked to the signed-in e-mail. */
export type HistoryEntry = {
  id: string;
  reference: string | null;
  createdAt: string;
  status: "received" | "inReview" | "replied" | "closedWon" | "closed";
  itemCount: number;
  currency: string | null;
  total: number | null;
};

export type HistoryItem = {
  productId: string | null;
  variantId: string | null;
  sku: string | null;
  name: string;
  quantity: number;
  image: string | null;
};

export type HistoryDetail = HistoryEntry & {
  message: string | null;
  items: HistoryItem[];
};

/** Line the client can push into the local quote list. */
export type ReorderLine = { productId: string; variantId: string | null; quantity: number; sku: string; name: string };
export type ReorderResult = { items: ReorderLine[]; skipped: Array<{ sku: string; name: string }>; countryCode: string | null };
