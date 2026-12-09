import type {
  AccountType,
  AddressKind,
  CompanyMemberRole,
  CustomerAddress,
  OrderStatus,
  TaxIdType,
} from "@/lib/account/types";

export type CustomerStatus = "active" | "blocked";

/** One row of /admin/customers. Tax id is always masked here (S17). */
export type AdminCustomerRow = {
  id: string;
  accountType: AccountType;
  legalName: string;
  tradeName: string | null;
  countryCode: string;
  taxIdMasked: string;
  taxIdType: TaxIdType | null;
  taxIdLabel: string | null;
  status: CustomerStatus;
  complete: boolean;
  memberCount: number;
  openOrderCount: number;
  orderCount: number;
  lastActivityAt: string;
  createdAt: string;
  crmAccountId: string | null;
};

export type AdminCustomerDetail = AdminCustomerRow & {
  website: string | null;
  phoneE164: string | null;
  defaultCurrency: string | null;
  registration: Record<string, string>;
  completedAt: string | null;
  updatedAt: string | null;
  ownerName: string | null;
  lastOrderAt: string | null;
  needsAction: { kind: "incomplete" | "blocked" | "staffAction" | "unreadMessages"; count?: number }[];
  pendingInviteCount: number;
};

export type AdminCustomerMember = {
  userId: string;
  role: CompanyMemberRole;
  status: "active" | "removed";
  fullName: string | null;
  emailMasked: string;
  jobTitle: string | null;
  phoneE164: string | null;
  locale: string;
  profileStatus: "active" | "disabled" | "deleted";
  firstLoginAt: string | null;
  joinedAt: string;
};

export type AdminCustomerInvite = {
  id: string;
  emailMasked: string;
  role: CompanyMemberRole;
  expiresAt: string;
  createdAt: string;
  expired: boolean;
};

export type AdminCustomerOrder = {
  id: string;
  reference: string;
  kind: "rfq" | "purchase";
  status: OrderStatus;
  currency: string | null;
  total: number | null;
  assigneeName: string | null;
  needsStaffAction: boolean;
  currentQuoteVersion: number;
  quoteValidUntil: string | null;
  submissionId: string | null;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
};

export type AdminQuoteVersion = {
  id: string;
  orderId: string;
  orderReference: string;
  version: number;
  status: "draft" | "published" | "superseded" | "accepted" | "declined" | "expired";
  currency: string | null;
  total: number | null;
  validUntil: string | null;
  publishedByLabel: string | null;
  publishedAt: string | null;
};

/** Legacy quote form submission linked to a member of the company (read-only, no meta). */
export type AdminLegacySubmission = {
  id: string;
  status: string;
  referenceId: string | null;
  total: number | null;
  currency: string | null;
  itemCount: number;
  createdAt: string;
};

export type AdminCustomerMessage = {
  id: string;
  orderId: string;
  orderReference: string;
  authorType: "customer" | "staff";
  authorLabel: string | null;
  body: string;
  readByStaffAt: string | null;
  readByCustomerAt: string | null;
  createdAt: string;
};

export type AdminActivityItem = {
  id: string;
  source: "customer" | "staff" | "email";
  actorLabel: string | null;
  action: string;
  targetType: string | null;
  details: string | null;
  createdAt: string;
};

export type AdminCustomerNote = {
  id: string;
  authorId: string | null;
  authorLabel: string | null;
  body: string;
  createdAt: string;
  updatedAt: string;
  mine: boolean;
};

export type AdminAddressInput = {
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

export type { CustomerAddress };
