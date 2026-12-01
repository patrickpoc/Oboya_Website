import "server-only";

import { normalizeCountryCode, type CasdoorProfile } from "@/lib/auth/casdoor/profile";
import { evaluateCasdoorPolicy, type CasdoorPolicyCode } from "@/lib/auth/casdoor/policy";
import { isValidRoleId } from "@/lib/cms/permissions/access-types";
import { createServiceClient } from "@/lib/supabase/admin";

/**
 * Casdoor identities for the admin CMS. Every function here uses the service
 * role, so callers must already have verified the OIDC response (callback) or
 * the acting admin (route guards).
 */

export type CasdoorSessionSeed = {
  email: string;
  otp: string;
  userId: string;
};

export type CasdoorLinkErrorCode =
  | "conflict"
  | "already_linked"
  | "not_found"
  | "no_password"
  | "policy"
  | "pending"
  | "rejected"
  | "inactive"
  | "invalid_role"
  | "request_failed"
  | "failed";

export class CasdoorLinkError extends Error {
  constructor(
    public readonly code: CasdoorLinkErrorCode,
    message: string,
    public readonly policyCode: CasdoorPolicyCode | null = null
  ) {
    super(message);
  }
}

export type CasdoorAccessIntent = "login" | "link";
export type CasdoorRequestStatus = "pending" | "approved" | "rejected" | "revoked";

export type CasdoorAccessRequest = {
  id: string;
  sub: string;
  userId: string;
  email: string;
  displayName: string;
  title: string | null;
  country: string | null;
  countryCode: string | null;
  location: string | null;
  phone: string | null;
  region: string | null;
  company: string | null;
  avatar: string | null;
  casdoorType: string | null;
  casdoorTags: string[];
  casdoorRoles: string[];
  organization: string | null;
  intent: CasdoorAccessIntent;
  /** The request targets an admin account that existed before Casdoor. */
  targetExisting: boolean;
  status: CasdoorRequestStatus;
  reviewNote: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
};

export type CasdoorLinkInfo = {
  linked: boolean;
  sub: string | null;
  email: string | null;
  displayName: string | null;
  title: string | null;
  phone: string | null;
  countryCode: string | null;
  company: string | null;
  organization: string | null;
  linkedAt: string | null;
  canUnlink: boolean;
  request: { status: CasdoorRequestStatus; intent: CasdoorAccessIntent; createdAt: string } | null;
};

const USER_PAGE_SIZE = 200;
const MAX_USER_PAGES = 100;

const LINKED_METADATA_KEYS = [
  "casdoor_sub",
  "casdoor_email",
  "casdoor_display_name",
  "casdoor_title",
  "casdoor_country",
  "casdoor_country_code",
  "casdoor_location",
  "casdoor_phone",
  "casdoor_region",
  "casdoor_company",
  "casdoor_avatar",
  "casdoor_type",
  "casdoor_tags",
  "casdoor_roles",
  "casdoor_organization",
  "casdoor_linked_at",
  "casdoor_auth_at",
] as const;

const REQUEST_COLUMNS = [
  "id",
  "sub",
  "user_id",
  "email",
  "display_name",
  "title",
  "country",
  "country_code",
  "location",
  "phone",
  "region",
  "company",
  "avatar",
  "casdoor_type",
  "casdoor_tags",
  "casdoor_roles",
  "organization",
  "intent",
  "target_existing",
  "status",
  "review_note",
  "reviewed_by",
  "reviewed_at",
  "created_at",
].join(", ");

type RequestRow = {
  id: string;
  sub: string;
  user_id: string;
  email: string;
  display_name: string | null;
  title: string | null;
  country: string | null;
  country_code: string | null;
  location: string | null;
  phone: string | null;
  region: string | null;
  company: string | null;
  avatar: string | null;
  casdoor_type: string | null;
  casdoor_tags: string[] | null;
  casdoor_roles: string[] | null;
  organization: string | null;
  intent: string;
  target_existing: boolean | null;
  status: string;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
};

type ContactRow = {
  name: string | null;
  job_title: string | null;
  phone: string | null;
  country_code: string | null;
  company: string | null;
  avatar_url: string | null;
  status: string;
};

function toAccessRequest(row: RequestRow): CasdoorAccessRequest {
  return {
    id: row.id,
    sub: row.sub,
    userId: row.user_id,
    email: row.email,
    displayName: row.display_name || row.email,
    title: row.title,
    country: row.country,
    countryCode: row.country_code,
    location: row.location,
    phone: row.phone,
    region: row.region,
    company: row.company,
    avatar: row.avatar,
    casdoorType: row.casdoor_type,
    casdoorTags: row.casdoor_tags ?? [],
    casdoorRoles: row.casdoor_roles ?? [],
    organization: row.organization,
    intent: row.intent === "link" ? "link" : "login",
    targetExisting: row.target_existing === true,
    status:
      row.status === "approved" || row.status === "rejected" || row.status === "revoked"
        ? row.status
        : "pending",
    reviewNote: row.review_note,
    reviewedBy: row.reviewed_by,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
  };
}

function profileFromRequest(request: CasdoorAccessRequest): CasdoorProfile {
  return {
    sub: request.sub,
    email: request.email,
    displayName: request.displayName,
    avatar: request.avatar,
    title: request.title,
    country: request.country,
    countryCode: request.countryCode,
    location: request.location,
    phone: request.phone,
    region: request.region,
    company: request.company,
    casdoorType: request.casdoorType,
    casdoorTags: request.casdoorTags,
    casdoorRoles: request.casdoorRoles,
    organization: request.organization,
  };
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function profileMetadata(profile: CasdoorProfile, authAt: number) {
  return {
    casdoor_sub: profile.sub,
    casdoor_email: profile.email,
    casdoor_display_name: profile.displayName,
    casdoor_title: profile.title,
    casdoor_country: profile.country,
    casdoor_country_code: profile.countryCode,
    casdoor_location: profile.location,
    casdoor_phone: profile.phone,
    casdoor_region: profile.region,
    casdoor_company: profile.company,
    casdoor_avatar: profile.avatar,
    casdoor_type: profile.casdoorType,
    casdoor_tags: profile.casdoorTags,
    casdoor_roles: profile.casdoorRoles,
    casdoor_organization: profile.organization,
    casdoor_linked_at: new Date(authAt).toISOString(),
    casdoor_auth_at: authAt,
  };
}

/**
 * Casdoor fills only the profile fields that are still empty, so details a
 * user or admin edited in the CMS are never overwritten by a sign-in.
 */
export function emptyProfilePatch(
  profile: Pick<CasdoorProfile, "displayName" | "title" | "phone" | "countryCode" | "company" | "avatar">,
  current: Partial<Omit<ContactRow, "status">> | null
): Record<string, string> {
  const patch: Record<string, string> = {};
  const countryCode = normalizeCountryCode(profile.countryCode);
  if (!current?.name && profile.displayName) patch.name = profile.displayName.slice(0, 120);
  if (!current?.job_title && profile.title) patch.job_title = profile.title.slice(0, 120);
  if (!current?.phone && profile.phone) patch.phone = profile.phone.slice(0, 40);
  if (!current?.country_code && countryCode) patch.country_code = countryCode;
  if (!current?.company && profile.company) patch.company = profile.company.slice(0, 200);
  if (!current?.avatar_url && profile.avatar && /^https:\/\//i.test(profile.avatar)) {
    patch.avatar_url = profile.avatar.slice(0, 500);
  }
  return patch;
}

function assertPolicy(profile: CasdoorProfile) {
  const result = evaluateCasdoorPolicy(profile);
  if (!result.allowed) {
    throw new CasdoorLinkError("policy", result.message, result.code);
  }
}

function metadataText(metadata: Record<string, unknown>, key: string): string {
  const value = metadata[key];
  return typeof value === "string" ? value.trim() : "";
}

async function findUserByEmail(email: string) {
  const admin = createServiceClient();
  const normalized = normalizeEmail(email);

  for (let page = 1; page <= MAX_USER_PAGES; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: USER_PAGE_SIZE });
    if (error) throw new CasdoorLinkError("failed", `Supabase user lookup failed: ${error.message}`);

    const users = data?.users ?? [];
    const match = users.find((user) => normalizeEmail(user.email ?? "") === normalized);
    if (match) return match;
    if (users.length < USER_PAGE_SIZE) break;
  }
  return null;
}

async function findBinding(sub: string) {
  const admin = createServiceClient();
  const { data, error } = await admin
    .from("cms_casdoor_sessions")
    .select("user_id")
    .eq("sub", sub)
    .maybeSingle<{ user_id: string }>();
  if (error) throw new CasdoorLinkError("failed", `Casdoor link lookup failed: ${error.message}`);
  return data;
}

async function loadContact(userId: string): Promise<ContactRow | null> {
  const admin = createServiceClient();
  const { data, error } = await admin
    .from("cms_user_profiles")
    .select("name, job_title, phone, country_code, company, avatar_url, status")
    .eq("id", userId)
    .maybeSingle<ContactRow>();
  if (error) throw new CasdoorLinkError("failed", `Profile lookup failed: ${error.message}`);
  return data;
}

async function findActiveRequest(sub: string, userId: string): Promise<CasdoorAccessRequest | null> {
  const admin = createServiceClient();
  const { data, error } = await admin
    .from("cms_casdoor_access_requests")
    .select(REQUEST_COLUMNS)
    .eq("sub", sub)
    .eq("user_id", userId)
    .in("status", ["pending", "approved"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<RequestRow>();
  if (error) {
    throw new CasdoorLinkError("request_failed", `Casdoor access request lookup failed: ${error.message}`);
  }
  return data ? toAccessRequest(data) : null;
}

async function latestRequestForUser(userId: string): Promise<CasdoorAccessRequest | null> {
  const admin = createServiceClient();
  const { data, error } = await admin
    .from("cms_casdoor_access_requests")
    .select(REQUEST_COLUMNS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<RequestRow>();
  if (error) {
    throw new CasdoorLinkError("request_failed", `Casdoor access request lookup failed: ${error.message}`);
  }
  return data ? toAccessRequest(data) : null;
}

async function createAccessRequest(
  profile: CasdoorProfile,
  userId: string,
  intent: CasdoorAccessIntent,
  targetExisting: boolean
): Promise<CasdoorAccessRequest> {
  const admin = createServiceClient();
  const { data, error } = await admin
    .from("cms_casdoor_access_requests")
    .insert({
      sub: profile.sub,
      user_id: userId,
      email: normalizeEmail(profile.email),
      display_name: profile.displayName,
      title: profile.title,
      country: profile.country,
      country_code: profile.countryCode,
      location: profile.location,
      phone: profile.phone,
      region: profile.region,
      company: profile.company,
      avatar: profile.avatar,
      casdoor_type: profile.casdoorType,
      casdoor_tags: profile.casdoorTags,
      casdoor_roles: profile.casdoorRoles,
      organization: profile.organization,
      intent,
      target_existing: targetExisting,
      status: "pending",
    })
    .select(REQUEST_COLUMNS)
    .single<RequestRow>();

  if (error) {
    // A concurrent sign-in may have created the pending row first.
    const existing = await findActiveRequest(profile.sub, userId);
    if (existing) return existing;
    throw new CasdoorLinkError("request_failed", `Casdoor access request failed: ${error.message}`);
  }
  return toAccessRequest(data);
}

/**
 * Always called before a Casdoor identity is used. It records a review request
 * and returns whether an admin has already approved this exact sub/user pair.
 */
async function requestCasdoorAccess(
  profile: CasdoorProfile,
  intent: CasdoorAccessIntent,
  userId: string,
  targetExisting: boolean
): Promise<CasdoorAccessRequest> {
  assertPolicy(profile);

  const binding = await findBinding(profile.sub);
  if (binding && binding.user_id !== userId) {
    throw new CasdoorLinkError("conflict", "This Casdoor account is linked to a different admin user");
  }

  const existing = await findActiveRequest(profile.sub, userId);
  if (existing) return existing;
  return createAccessRequest(profile, userId, intent, targetExisting);
}

/**
 * Stores the verified Casdoor snapshot on the auth user, binds the subject and
 * fills empty profile fields. Runs on approval and on every later sign-in, so
 * account details changed in Casdoor flow into the website.
 */
async function applyCasdoorIdentity(profile: CasdoorProfile, userId: string, authAt: number) {
  const admin = createServiceClient();
  const { data: user, error: userError } = await admin.auth.admin.getUserById(userId);
  if (userError || !user.user) {
    throw new CasdoorLinkError("not_found", "Admin user could not be loaded");
  }
  const metadata = {
    ...((user.user.user_metadata ?? {}) as Record<string, unknown>),
    ...profileMetadata(profile, authAt),
  };
  const { error: updateError } = await admin.auth.admin.updateUserById(userId, {
    user_metadata: metadata,
  });
  if (updateError) {
    throw new CasdoorLinkError("failed", `Supabase user update failed: ${updateError.message}`);
  }

  const { error: sessionError } = await admin.from("cms_casdoor_sessions").upsert(
    { sub: profile.sub, user_id: userId, logout_at: null, updated_at: new Date(authAt).toISOString() },
    { onConflict: "sub" }
  );
  if (sessionError) {
    throw new CasdoorLinkError("failed", `Casdoor session link failed: ${sessionError.message}`);
  }

  const current = await loadContact(userId);
  if (!current) return;
  const patch = emptyProfilePatch(profile, current);
  if (Object.keys(patch).length === 0) return;
  const { error: profileError } = await admin
    .from("cms_user_profiles")
    .update({ ...patch, updated_at: new Date(authAt).toISOString() })
    .eq("id", userId);
  if (profileError) {
    throw new CasdoorLinkError("failed", `Profile sync failed: ${profileError.message}`);
  }
}

/**
 * Creates the auth user and an INACTIVE profile for a first Casdoor sign-in.
 * The inactive row matters: the CMS would otherwise auto-provision an active
 * viewer profile for any authenticated user without one.
 */
async function createPendingUser(profile: CasdoorProfile, email: string): Promise<string> {
  const admin = createServiceClient();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { name: profile.displayName, casdoor_created: true },
  });
  if (error || !data.user) {
    throw new CasdoorLinkError("failed", `Supabase user creation failed: ${error?.message ?? "unknown error"}`);
  }

  const now = new Date().toISOString();
  const { error: profileError } = await admin.from("cms_user_profiles").upsert(
    {
      id: data.user.id,
      name: profile.displayName.slice(0, 120),
      role: "viewer",
      locale: "en",
      status: "inactive",
      must_change_password: false,
      created_at: now,
      updated_at: now,
      ...emptyProfilePatch(profile, null),
    },
    { onConflict: "id", ignoreDuplicates: true }
  );
  if (profileError) {
    await admin.auth.admin.deleteUser(data.user.id);
    throw new CasdoorLinkError("failed", `Profile creation failed: ${profileError.message}`);
  }
  return data.user.id;
}

/**
 * Login mode: resolve the Supabase user behind a Casdoor identity. A first
 * sign-in creates a disabled user and a pending review request, but returns
 * no OTP, so the callback never opens an admin session before approval.
 */
export async function provisionCasdoorSession(
  profile: CasdoorProfile,
  authAt: number
): Promise<CasdoorSessionSeed> {
  assertPolicy(profile);

  const admin = createServiceClient();
  const email = normalizeEmail(profile.email);
  const binding = await findBinding(profile.sub);

  // An existing binding wins over the email, so a changed Casdoor email still
  // signs in to the same admin account.
  let userId = binding?.user_id ?? "";
  let sessionEmail = email;
  let targetExisting = false;
  if (userId) {
    const { data, error } = await admin.auth.admin.getUserById(userId);
    if (error || !data.user?.email) {
      throw new CasdoorLinkError("not_found", "Linked admin user could not be loaded");
    }
    sessionEmail = normalizeEmail(data.user.email);
  } else {
    const match = await findUserByEmail(email);
    if (match) {
      const linkedSub = metadataText((match.user_metadata ?? {}) as Record<string, unknown>, "casdoor_sub");
      if (linkedSub && linkedSub !== profile.sub) {
        throw new CasdoorLinkError(
          "already_linked",
          "This admin account is linked to a different Casdoor account"
        );
      }
      userId = match.id;
      targetExisting = match.user_metadata?.casdoor_created !== true;
    } else {
      userId = await createPendingUser(profile, email);
    }
  }

  const request = await requestCasdoorAccess(profile, "login", userId, targetExisting);
  if (request.status !== "approved") {
    throw new CasdoorLinkError("pending", "Casdoor sign-in is waiting for admin approval");
  }

  const contact = await loadContact(userId);
  if (!contact || contact.status !== "active") {
    throw new CasdoorLinkError("inactive", "The admin account is not active");
  }

  await applyCasdoorIdentity(profile, userId, authAt);

  const { data: link, error: linkError } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: sessionEmail,
  });
  const emailOtp = link?.properties?.email_otp;
  if (linkError || !emailOtp) {
    throw new CasdoorLinkError(
      "failed",
      `Supabase OTP generation failed: ${linkError?.message ?? "no OTP returned"}`
    );
  }

  return { email: sessionEmail, otp: emailOtp, userId };
}

/** Link mode started from /admin/profile; binding is applied only after review. */
export async function requestCasdoorLink(profile: CasdoorProfile, userId: string): Promise<void> {
  const { data } = await createServiceClient().auth.admin.getUserById(userId);
  const linkedSub = metadataText((data.user?.user_metadata ?? {}) as Record<string, unknown>, "casdoor_sub");
  if (linkedSub && linkedSub !== profile.sub) {
    throw new CasdoorLinkError("already_linked", "Unlink the current Casdoor account first");
  }

  // Link mode runs inside the account owner's own session, so ownership of
  // the target account is already proven.
  const request = await requestCasdoorAccess(profile, "link", userId, false);
  if (request.status !== "approved") {
    throw new CasdoorLinkError("pending", "Casdoor link is waiting for admin approval");
  }
  await applyCasdoorIdentity(profile, userId, Date.now());
}

/**
 * Super-admin decision. A first Casdoor sign-in gets the reviewed role and is
 * activated. An account that already existed keeps its role and status: the
 * approval only attaches the identity (role changes stay in Users).
 */
export async function approveCasdoorRequest(input: {
  requestId: string;
  actorId: string;
  role: string;
  note: string | null;
}): Promise<CasdoorAccessRequest> {
  if (!isValidRoleId(input.role)) throw new CasdoorLinkError("invalid_role", "Invalid role");

  const admin = createServiceClient();
  const { data, error } = await admin
    .from("cms_casdoor_access_requests")
    .select(REQUEST_COLUMNS)
    .eq("id", input.requestId)
    .eq("status", "pending")
    .maybeSingle<RequestRow>();
  if (error) {
    throw new CasdoorLinkError("request_failed", `Casdoor request lookup failed: ${error.message}`);
  }
  if (!data) throw new CasdoorLinkError("not_found", "Casdoor request not found or already reviewed");

  const request = toAccessRequest(data);
  const profile = profileFromRequest(request);
  assertPolicy(profile);

  const binding = await findBinding(profile.sub);
  if (binding && binding.user_id !== request.userId) {
    throw new CasdoorLinkError("conflict", "This Casdoor account is linked to a different admin user");
  }

  const { data: authUser, error: authError } = await admin.auth.admin.getUserById(request.userId);
  if (authError || !authUser.user) {
    throw new CasdoorLinkError("not_found", "Admin user could not be loaded");
  }
  const createdByCasdoor = authUser.user.user_metadata?.casdoor_created === true;
  const contact = await loadContact(request.userId);
  const now = new Date().toISOString();

  if (!contact) {
    const { error: insertError } = await admin.from("cms_user_profiles").insert({
      id: request.userId,
      name: profile.displayName.slice(0, 120),
      role: input.role,
      locale: "en",
      status: "active",
      must_change_password: false,
      created_at: now,
      updated_at: now,
    });
    if (insertError) throw new CasdoorLinkError("failed", `Profile creation failed: ${insertError.message}`);
  } else if (createdByCasdoor && contact.status !== "active") {
    const { error: activateError } = await admin
      .from("cms_user_profiles")
      .update({ role: input.role, status: "active", must_change_password: false, updated_at: now })
      .eq("id", request.userId);
    if (activateError) {
      throw new CasdoorLinkError("failed", `User activation failed: ${activateError.message}`);
    }
  }

  await applyCasdoorIdentity(profile, request.userId, Date.now());

  const { data: reviewed, error: reviewError } = await admin
    .from("cms_casdoor_access_requests")
    .update({
      status: "approved",
      review_note: input.note,
      reviewed_by: input.actorId,
      reviewed_at: now,
      updated_at: now,
    })
    .eq("id", request.id)
    .eq("status", "pending")
    .select(REQUEST_COLUMNS)
    .maybeSingle<RequestRow>();
  if (reviewError || !reviewed) {
    throw new CasdoorLinkError(
      "request_failed",
      `Casdoor approval failed: ${reviewError?.message ?? "request was already reviewed"}`
    );
  }
  return toAccessRequest(reviewed);
}

/** Super-admin decision: deny a pending request. The user gets no session. */
export async function rejectCasdoorRequest(input: {
  requestId: string;
  actorId: string;
  note: string | null;
}): Promise<CasdoorAccessRequest> {
  const now = new Date().toISOString();
  const { data, error } = await createServiceClient()
    .from("cms_casdoor_access_requests")
    .update({
      status: "rejected",
      review_note: input.note,
      reviewed_by: input.actorId,
      reviewed_at: now,
      updated_at: now,
    })
    .eq("id", input.requestId)
    .eq("status", "pending")
    .select(REQUEST_COLUMNS)
    .maybeSingle<RequestRow>();
  if (error) {
    throw new CasdoorLinkError("request_failed", `Casdoor rejection failed: ${error.message}`);
  }
  if (!data) throw new CasdoorLinkError("not_found", "Casdoor request not found or already reviewed");
  return toAccessRequest(data);
}

export async function listCasdoorAccessRequests(): Promise<CasdoorAccessRequest[]> {
  const { data, error } = await createServiceClient()
    .from("cms_casdoor_access_requests")
    .select(REQUEST_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(200)
    .returns<RequestRow[]>();
  if (error) {
    throw new CasdoorLinkError("request_failed", `Casdoor requests read failed: ${error.message}`);
  }
  return (data ?? []).map(toAccessRequest);
}

/** Password sign-in must keep working before the Casdoor link is removed. */
function canUnlinkWithMetadata(metadata: Record<string, unknown>): boolean {
  return metadata.casdoor_created !== true || metadata.has_password === true;
}

/** Link state and imported Casdoor fields for /admin/profile. */
export async function getCasdoorLinkInfo(userId: string): Promise<CasdoorLinkInfo> {
  const admin = createServiceClient();
  const [{ data: user, error: userError }, binding, request] = await Promise.all([
    admin.auth.admin.getUserById(userId),
    admin
      .from("cms_casdoor_sessions")
      .select("sub, updated_at")
      .eq("user_id", userId)
      .maybeSingle<{ sub: string; updated_at: string }>(),
    latestRequestForUser(userId),
  ]);
  if (userError || !user.user) throw new CasdoorLinkError("not_found", "Admin user could not be loaded");
  if (binding.error) throw new CasdoorLinkError("failed", `Casdoor link lookup failed: ${binding.error.message}`);

  const metadata = (user.user.user_metadata ?? {}) as Record<string, unknown>;
  const linked = Boolean(binding.data);
  const read = (key: string) => (linked ? metadataText(metadata, key) || null : null);
  return {
    linked,
    sub: binding.data?.sub ?? null,
    email: read("casdoor_email"),
    displayName: read("casdoor_display_name"),
    title: read("casdoor_title"),
    phone: read("casdoor_phone"),
    countryCode: normalizeCountryCode(read("casdoor_country_code") ?? read("casdoor_country")),
    company: read("casdoor_company"),
    organization: read("casdoor_organization"),
    linkedAt: read("casdoor_linked_at"),
    canUnlink: canUnlinkWithMetadata(metadata),
    request: request
      ? { status: request.status, intent: request.intent, createdAt: request.createdAt }
      : null,
  };
}

/** Removes the link; a later re-link goes through admin review again. */
export async function unlinkCasdoorAccount(userId: string): Promise<void> {
  const admin = createServiceClient();
  const { data: user, error: userError } = await admin.auth.admin.getUserById(userId);
  if (userError || !user.user) {
    throw new CasdoorLinkError("not_found", "Admin user could not be loaded");
  }

  const current = (user.user.user_metadata ?? {}) as Record<string, unknown>;
  if (!canUnlinkWithMetadata(current)) {
    throw new CasdoorLinkError("no_password", "Set a password before unlinking Casdoor");
  }

  const metadata = { ...current };
  for (const key of LINKED_METADATA_KEYS) delete metadata[key];
  const { error: updateError } = await admin.auth.admin.updateUserById(userId, {
    user_metadata: metadata,
  });
  if (updateError) {
    throw new CasdoorLinkError("failed", `Supabase user update failed: ${updateError.message}`);
  }

  const { error: deleteError } = await admin.from("cms_casdoor_sessions").delete().eq("user_id", userId);
  if (deleteError) {
    throw new CasdoorLinkError("failed", `Casdoor link removal failed: ${deleteError.message}`);
  }

  const { error: revokeError } = await admin
    .from("cms_casdoor_access_requests")
    .update({ status: "revoked", reviewed_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("status", "approved");
  if (revokeError) {
    throw new CasdoorLinkError("request_failed", `Casdoor link revocation failed: ${revokeError.message}`);
  }
}

/**
 * "Sync from Casdoor": copies the imported name and title into the profile
 * and fills empty contact fields. Never overwrites phone/country/company.
 */
export async function syncCasdoorProfile(userId: string): Promise<boolean> {
  const admin = createServiceClient();
  const { data: user, error: userError } = await admin.auth.admin.getUserById(userId);
  if (userError || !user.user) {
    throw new CasdoorLinkError("not_found", "Admin user could not be loaded");
  }

  const metadata = (user.user.user_metadata ?? {}) as Record<string, unknown>;
  const displayName = metadataText(metadata, "casdoor_display_name");
  if (!metadataText(metadata, "casdoor_sub") || !displayName) return false;

  const title = metadataText(metadata, "casdoor_title");
  const current = await loadContact(userId);
  const patch = emptyProfilePatch(
    {
      displayName,
      title: title || null,
      phone: metadataText(metadata, "casdoor_phone") || null,
      countryCode:
        metadataText(metadata, "casdoor_country_code") || metadataText(metadata, "casdoor_country") || null,
      company: metadataText(metadata, "casdoor_company") || null,
      avatar: metadataText(metadata, "casdoor_avatar") || null,
    },
    current
  );

  const { error } = await admin
    .from("cms_user_profiles")
    .update({
      ...patch,
      name: displayName.slice(0, 120),
      job_title: title ? title.slice(0, 120) : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", userId);
  if (error) throw new CasdoorLinkError("failed", `Profile sync failed: ${error.message}`);
  return true;
}

/** Called by the OIDC back-channel logout receiver after token verification. */
export async function markCasdoorSessionLoggedOut(sub: string): Promise<void> {
  const { error } = await createServiceClient()
    .from("cms_casdoor_sessions")
    .update({ logout_at: new Date().toISOString() })
    .eq("sub", sub);
  if (error) throw new Error(`Casdoor logout record failed: ${error.message}`);
}

/**
 * A back-channel logout records the logout time against the Casdoor `sub`.
 * A Supabase session opened before that instant is no longer accepted, even
 * though Supabase access tokens are stateless.
 */
export async function isCasdoorSessionRevoked(user: {
  user_metadata?: Record<string, unknown> | null;
}): Promise<boolean> {
  const metadata = user.user_metadata ?? {};
  const sub = metadataText(metadata, "casdoor_sub");
  if (!sub) return false;

  const authAt = Number(metadata.casdoor_auth_at);
  if (!Number.isFinite(authAt) || authAt <= 0) return false;

  const { data, error } = await createServiceClient()
    .from("cms_casdoor_sessions")
    .select("logout_at")
    .eq("sub", sub)
    .maybeSingle<{ logout_at: string | null }>();
  if (error || !data?.logout_at) return false;

  const loggedOutAt = Date.parse(data.logout_at);
  return Number.isFinite(loggedOutAt) && loggedOutAt > authAt;
}
