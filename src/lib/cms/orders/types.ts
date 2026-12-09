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

export type AdminOrderDetail = AdminOrderRow & {
  kind: "rfq" | "purchase";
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
