import type { OrderStatus } from "@/lib/account/types";

export type CrmSyncStatus = "pending" | "sent" | "failed" | "skipped";

/** One row of /admin/orders. No contact data: only company name and country. */
export type AdminOrderRow = {
  id: string;
  reference: string;
  status: OrderStatus;
  companyId: string;
  companyName: string;
  countryCode: string;
  currency: string | null;
  kind: "rfq" | "purchase";
  paymentStatus: string;
  /** Paid orders only: grand total charged. */
  totalAmount: number | null;
  gateway: string | null;
  accountSlug: string | null;
  accountLabel: string | null;
  itemCount: number;
  assigneeId: string | null;
  assigneeName: string | null;
  needsStaffAction: boolean;
  unreadMessages: number;
  quoteValidUntil: string | null;
  currentQuoteVersion: number;
  createdAt: string;
  updatedAt: string;
};

export type AdminOrderItem = {
  id: string;
  sku: string;
  name: string;
  quantity: number;
  unit: string | null;
  unitPrice: number | null;
  currency: string | null;
};

export type AdminQuoteLine = {
  sku?: string;
  name?: string;
  quantity?: number;
  unitPrice?: number | null;
  total?: number | null;
};

export type AdminOrderVersion = {
  id: string;
  version: number;
  status: "draft" | "published" | "superseded" | "accepted" | "declined" | "expired";
  currency: string | null;
  lines: AdminQuoteLine[];
  total: number | null;
  customerNote: string | null;
  validUntil: string | null;
  hasDocument: boolean;
  publishedByLabel: string | null;
  publishedAt: string | null;
};

export type AdminOrderEvent = {
  id: string;
  kind: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus | null;
  actorType: "customer" | "staff" | "system";
  actorLabel: string | null;
  createdAt: string;
};

export type AdminOrderMessage = {
  id: string;
  authorType: "customer" | "staff";
  authorLabel: string | null;
  body: string;
  readByStaffAt: string | null;
  createdAt: string;
};

/** Per legal entity share of a paid cart (snapshot taken when the attempt was created). */
export type AdminAllocation = { accountSlug: string; legalEntityName: string; amount: number; percent: number; skus: string[] };

export type AdminPaymentAttempt = {
  id: string;
  attemptNo: number;
  status: string;
  gateway: string;
  environment: string;
  accountSlug: string | null;
  legalEntityName: string | null;
  taxId: string | null;
  preferenceId: string | null;
  sessionId: string | null;
  paymentId: string | null;
  providerStatus: string | null;
  providerStatusDetail: string | null;
  paymentMethod: string | null;
  paymentType: string | null;
  installments: number | null;
  amount: number;
  currency: string;
  feeAmount: number | null;
  netAmount: number | null;
  refundedAmount: number;
  /** amount - refundedAmount while the payment is refundable, else 0. */
  refundable: number;
  mixedCart: boolean;
  allocations: AdminAllocation[];
  stockState: string;
  moneyReleaseDate: string | null;
  redirectUrl: string | null;
  createdAt: string;
  approvedAt: string | null;
  expiresAt: string | null;
};

export type AdminPaymentRefund = {
  id: string;
  attemptId: string;
  providerRefundId: string | null;
  amount: number;
  status: string;
  reason: string | null;
  actorLabel: string | null;
  createdAt: string;
};

export type AdminOutboxDelivery = {
  id: string;
  target: string;
  event: string;
  status: string;
  attempts: number;
  lastError: string | null;
  sentAt: string | null;
  createdAt: string;
};

export type AdminPaymentInfo = {
  attempts: AdminPaymentAttempt[];
  refunds: AdminPaymentRefund[];
  outbox: AdminOutboxDelivery[];
  /** More than one approved payment on the same order. */
  duplicatePayment: boolean;
};

export type AdminOrderDetail = AdminOrderRow & {
  /** Null for RFQs that never had a payment attempt. */
  payment: AdminPaymentInfo | null;
  contactName: string | null;
  notes: string | null;
  submissionId: string | null;
  acceptedAt: string | null;
  crmSync: { status: CrmSyncStatus; attempts: number; lastError: string | null; syncedAt: string | null };
  items: AdminOrderItem[];
  versions: AdminOrderVersion[];
  events: AdminOrderEvent[];
  messages: AdminOrderMessage[];
  /** Staff actions the lifecycle allows from the current status. */
  actions: string[];
  canPublish: boolean;
  /** shopConfig.rfq.quoteValidityDays: pre-fills the quote expiry. */
  defaultValidityDays: number;
};
