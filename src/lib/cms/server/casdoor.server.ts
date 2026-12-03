import "server-only";

import { normalizeCountryCode, type CasdoorProfile } from "@/lib/auth/casdoor/profile";
import { evaluateCasdoorPolicy, type CasdoorPolicyCode } from "@/lib/auth/casdoor/policy";
import { isValidRoleId } from "@/lib/cms/permissions/access-types";
import { addAuditLogDurable } from "@/lib/cms/server/audit-logs.server";
import { createServiceClient } from "@/lib/supabase/admin";

/**
 * Casdoor identities for the admin CMS. Every function here uses the service
 * role, so callers must already have verified the OIDC response (callback) or
 * the acting admin (route guards).
 *
 * Authorization-relevant state (`casdoor_created`, `has_password`, the linked
 * `casdoor_sub` and the imported snapshot) lives in `app_metadata`, which only
 * the service role can write, plus the `cms_casdoor_sessions` binding table.
 * `user_metadata` is user-writable and is never trusted here.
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
  | "link_required"
  | "email_unverified"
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
  /** Null for a first Casdoor sign-in: the auth user is created on approval. */
  userId: string | null;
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
  /** Legacy flag: login mode no longer targets existing accounts (see link_required). */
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
  user_id: string | null;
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
    // Verified when the request was filed (login mode requires it).
    emailVerified: true,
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
  if (!current?.avatar_url && profile.avatar && /^https:\/\//.test(profile.avatar)) {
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

function appMetadata(user: { app_metadata?: unknown }): Record<string, unknown> {
  return (user.app_metadata ?? {}) as Record<string, unknown>;
}

/** Best-effort: an audit failure must not undo an access decision. */
async function audit(entry: {
  userId: string;
  userName: string;
  action: string;
  resourceId?: string;
  details?: string;
}) {
  try {
    await addAuditLogDurable({ ...entry, module: "users" });
  } catch (error) {
    console.error("Casdoor audit log failed:", error);
  }
}

async function findUserIdByEmail(email: string): Promise<string | null> {
  const { data, error } = await createServiceClient().rpc("cms_casdoor_find_user_id_by_email", {
    p_email: normalizeEmail(email),
  });
  if (error) throw new CasdoorLinkError("failed", `Supabase user lookup failed: ${error.message}`);
  return typeof data === "string" && data ? data : null;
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

async function findBindingForUser(userId: string) {
  const { data, error } = await createServiceClient()
    .from("cms_casdoor_sessions")
    .select("sub, updated_at")
    .eq("user_id", userId)
    .maybeSingle<{ sub: string; updated_at: string }>();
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

async function latestRequestForSub(sub: string): Promise<CasdoorAccessRequest | null> {
  const { data, error } = await createServiceClient()
    .from("cms_casdoor_access_requests")
    .select(REQUEST_COLUMNS)
    .eq("sub", sub)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<RequestRow>();
  if (error) {
    throw new CasdoorLinkError("request_failed", `Casdoor access request lookup failed: ${error.message}`);
  }
  return data ? toAccessRequest(data) : null;
}

async function latestRequestForUser(userId: string): Promise<CasdoorAccessRequest | null> {
  const { data, error } = await createServiceClient()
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
  userId: string | null,
  intent: CasdoorAccessIntent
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
      target_existing: false,
      status: "pending",
    })
    .select(REQUEST_COLUMNS)
    .single<RequestRow>();

  if (error) {
    // A concurrent sign-in may have created the pending row first.
    const existing = await latestRequestForSub(profile.sub);
    if (existing?.status === "pending") return existing;
    throw new CasdoorLinkError("request_failed", `Casdoor access request failed: ${error.message}`);
  }
  return toAccessRequest(data);
}

/**
 * Always called before an unbound Casdoor identity is used. A rejected
 * identity stays rejected; otherwise it returns the pending/approved request
 * or records a new one for review.
 */
async function requestCasdoorAccess(
  profile: CasdoorProfile,
  intent: CasdoorAccessIntent,
  userId: string | null
): Promise<CasdoorAccessRequest> {
  assertPolicy(profile);

  const binding = await findBinding(profile.sub);
  if (binding && binding.user_id !== userId) {
    throw new CasdoorLinkError("conflict", "This Casdoor account is linked to a different admin user");
  }

  const latest = await latestRequestForSub(profile.sub);
  if (latest?.status === "rejected") {
    throw new CasdoorLinkError("rejected", "Casdoor access was rejected by an administrator");
  }
  if (latest?.status === "pending") {
    if (latest.userId && userId && latest.userId !== userId) {
      throw new CasdoorLinkError("conflict", "This Casdoor account has a pending request for another admin user");
    }
    if (!latest.userId && userId && intent === "link") {
      // Re-point an anonymous pending request so approval links this account.
      const { data, error } = await createServiceClient()
        .from("cms_casdoor_access_requests")
        .update({ user_id: userId, intent, updated_at: new Date().toISOString() })
        .eq("id", latest.id)
        .eq("status", "pending")
        .select(REQUEST_COLUMNS)
        .single<RequestRow>();
      if (error) throw new CasdoorLinkError("request_failed", `Casdoor request update failed: ${error.message}`);
      return toAccessRequest(data);
    }
    return latest;
  }
  if (latest?.status === "approved" && userId && latest.userId === userId) return latest;
  return createAccessRequest(profile, userId, intent);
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
  const { error: updateError } = await admin.auth.admin.updateUserById(userId, {
    app_metadata: { ...appMetadata(user.user), ...profileMetadata(profile, authAt) },
  });
  if (updateError) {
    throw new CasdoorLinkError("failed", `Supabase user update failed: ${updateError.message}`);
  }

  const { error: sessionError } = await admin.from("cms_casdoor_sessions").upsert(
    { sub: profile.sub, user_id: userId, updated_at: new Date(authAt).toISOString() },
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
 * Login mode: resolve the Supabase user behind a Casdoor identity. Only an
 * identity already bound to this exact `sub` signs in. An unbound identity
 * never attaches to an existing account by email (that would be account
 * takeover): it must link from an authenticated Profile session, or, for a new
 * person, wait for admin approval. No auth user exists before approval.
 */
export async function provisionCasdoorSession(
  profile: CasdoorProfile,
  authAt: number
): Promise<CasdoorSessionSeed> {
  assertPolicy(profile);

  const admin = createServiceClient();
  const email = normalizeEmail(profile.email);
  const binding = await findBinding(profile.sub);

  if (!binding) {
    if (!profile.emailVerified) {
      throw new CasdoorLinkError("email_unverified", "The Casdoor email address is not verified");
    }
    if (await findUserIdByEmail(email)) {
      throw new CasdoorLinkError(
        "link_required",
        "An account with this email exists; sign in with your password and link Casdoor from your profile"
      );
    }
    await requestCasdoorAccess(profile, "login", null);
    throw new CasdoorLinkError("pending", "Casdoor sign-in is waiting for admin approval");
  }

  // The binding wins over the email, so a changed Casdoor email still signs in
  // to the same admin account.
  const userId = binding.user_id;
  const { data: bound, error } = await admin.auth.admin.getUserById(userId);
  if (error || !bound.user?.email) {
    throw new CasdoorLinkError("not_found", "Linked admin user could not be loaded");
  }
  const sessionEmail = normalizeEmail(bound.user.email);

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
  const current = await findBindingForUser(userId);
  if (current && current.sub !== profile.sub) {
    throw new CasdoorLinkError("already_linked", "Unlink the current Casdoor account first");
  }

  // Link mode runs inside the account owner's own session, so ownership of
  // the target account is already proven.
  if (!current) {
    const request = await requestCasdoorAccess(profile, "link", userId);
    if (request.status !== "approved") {
      throw new CasdoorLinkError("pending", "Casdoor link is waiting for admin approval");
    }
  }
  await applyCasdoorIdentity(profile, userId, Date.now());
  await audit({
    userId,
    userName: profile.displayName,
    action: "casdoor.link",
    resourceId: userId,
    details: `sub ${profile.sub}`,
  });
}

/**
 * Super-admin decision. The request is claimed atomically first, so two
 * concurrent approvals cannot both activate/bind. A first Casdoor sign-in then
 * creates the auth user and an active profile with the reviewed role; a link
 * request only attaches the identity to the existing account.
 */
export async function approveCasdoorRequest(input: {
  requestId: string;
  actorId: string;
  actorName?: string;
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

  const now = new Date().toISOString();
  const { data: claimed, error: claimError } = await admin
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
  if (claimError) {
    throw new CasdoorLinkError("request_failed", `Casdoor approval failed: ${claimError.message}`);
  }
  if (!claimed) throw new CasdoorLinkError("not_found", "Casdoor request not found or already reviewed");

  let createdUserId: string | null = null;
  try {
    let userId = request.userId;
    if (!userId) {
      if (await findUserIdByEmail(request.email)) {
        throw new CasdoorLinkError("conflict", "An account with this email already exists");
      }
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: request.email,
        email_confirm: true,
        user_metadata: { name: profile.displayName },
        app_metadata: { casdoor_created: true, casdoor_sub: profile.sub },
      });
      if (createError || !created.user) {
        throw new CasdoorLinkError("failed", `Supabase user creation failed: ${createError?.message ?? "unknown error"}`);
      }
      userId = created.user.id;
      createdUserId = userId;

      const { error: profileError } = await admin.from("cms_user_profiles").upsert(
        {
          id: userId,
          name: profile.displayName.slice(0, 120),
          role: input.role,
          locale: "en",
          status: "active",
          must_change_password: false,
          created_at: now,
          updated_at: now,
          ...emptyProfilePatch(profile, null),
        },
        { onConflict: "id" }
      );
      if (profileError) throw new CasdoorLinkError("failed", `Profile creation failed: ${profileError.message}`);

      const { error: attachError } = await admin
        .from("cms_casdoor_access_requests")
        .update({ user_id: userId })
        .eq("id", request.id);
      if (attachError) throw new CasdoorLinkError("request_failed", `Request update failed: ${attachError.message}`);
    } else if (!(await loadContact(userId))) {
      const { error: insertError } = await admin.from("cms_user_profiles").insert({
        id: userId,
        name: profile.displayName.slice(0, 120),
        role: input.role,
        locale: "en",
        status: "active",
        must_change_password: false,
        created_at: now,
        updated_at: now,
      });
      if (insertError) throw new CasdoorLinkError("failed", `Profile creation failed: ${insertError.message}`);
    }

    await applyCasdoorIdentity(profile, userId, Date.now());
  } catch (failure) {
    // Put the request back in the queue so the reviewer can retry.
    const { error: rollbackError } = await admin
      .from("cms_casdoor_access_requests")
      .update({
        status: "pending",
        user_id: request.userId,
        review_note: null,
        reviewed_by: null,
        reviewed_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", request.id);
    if (rollbackError) console.error("Casdoor approval rollback failed", rollbackError.message);
    if (!binding) {
      const { error: unbindError } = await admin.from("cms_casdoor_sessions").delete().eq("sub", profile.sub);
      if (unbindError) console.error("Casdoor binding rollback failed", unbindError.message);
    }
    if (createdUserId) {
      const { error: deleteError } = await admin.auth.admin.deleteUser(createdUserId);
      if (deleteError) console.error("Casdoor created-user rollback failed", deleteError.message);
    }
    throw failure;
  }

  const reviewed = toAccessRequest({ ...claimed, user_id: claimed.user_id ?? createdUserId });
  await audit({
    userId: input.actorId,
    userName: input.actorName ?? "Super Admin",
    action: "casdoor.approve",
    resourceId: reviewed.userId ?? request.id,
    details: `${reviewed.email} (${request.intent}) as ${input.role}`,
  });
  return reviewed;
}

/** Super-admin decision: deny a pending request. The user gets no session. */
export async function rejectCasdoorRequest(input: {
  requestId: string;
  actorId: string;
  actorName?: string;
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
  const rejected = toAccessRequest(data);
  await audit({
    userId: input.actorId,
    userName: input.actorName ?? "Super Admin",
    action: "casdoor.reject",
    resourceId: rejected.userId ?? rejected.id,
    details: `${rejected.email} (${rejected.intent})`,
  });
  return rejected;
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
    findBindingForUser(userId),
    latestRequestForUser(userId),
  ]);
  if (userError || !user.user) throw new CasdoorLinkError("not_found", "Admin user could not be loaded");

  const metadata = appMetadata(user.user);
  const linked = Boolean(binding);
  const read = (key: string) => (linked ? metadataText(metadata, key) || null : null);
  return {
    linked,
    sub: binding?.sub ?? null,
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
export async function unlinkCasdoorAccount(userId: string, actorName = "Admin"): Promise<void> {
  const admin = createServiceClient();
  const { data: user, error: userError } = await admin.auth.admin.getUserById(userId);
  if (userError || !user.user) {
    throw new CasdoorLinkError("not_found", "Admin user could not be loaded");
  }

  const current = appMetadata(user.user);
  if (!canUnlinkWithMetadata(current)) {
    throw new CasdoorLinkError("no_password", "Set a password before unlinking Casdoor");
  }

  // GoTrue merges app_metadata; null deletes a key.
  const cleared = Object.fromEntries(LINKED_METADATA_KEYS.map((key) => [key, null]));
  const { error: updateError } = await admin.auth.admin.updateUserById(userId, {
    app_metadata: cleared,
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
  await audit({ userId, userName: actorName, action: "casdoor.unlink", resourceId: userId });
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

  const metadata = appMetadata(user.user);
  const displayName = metadataText(metadata, "casdoor_display_name");
  if (!(await findBindingForUser(userId)) || !displayName) return false;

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

/**
 * Remembers a back-channel `jti` so a captured logout token cannot be
 * replayed. Returns false when it was already seen.
 */
export async function recordCasdoorLogoutToken(jti: string, expiresAt: Date): Promise<boolean> {
  const admin = createServiceClient();
  await admin.from("cms_casdoor_logout_tokens").delete().lt("expires_at", new Date().toISOString());
  const { error } = await admin
    .from("cms_casdoor_logout_tokens")
    .insert({ jti, expires_at: expiresAt.toISOString() });
  if (!error) return true;
  if (error.code === "23505") return false;
  throw new Error(`Casdoor logout token record failed: ${error.message}`);
}

export async function forgetCasdoorLogoutToken(jti: string): Promise<void> {
  await createServiceClient().from("cms_casdoor_logout_tokens").delete().eq("jti", jti);
}

/**
 * OIDC back-channel logout: deletes every Supabase session of the user bound
 * to this Casdoor `sub`, so refresh and access tokens stop working everywhere.
 * Returns false when the subject is not linked to any admin user.
 */
export async function revokeCasdoorSessions(sub: string): Promise<boolean> {
  const admin = createServiceClient();
  const binding = await findBinding(sub);
  if (!binding) return false;

  const { error } = await admin.rpc("cms_casdoor_revoke_user_sessions", { p_user_id: binding.user_id });
  if (error) throw new Error(`Casdoor session revocation failed: ${error.message}`);

  await admin
    .from("cms_casdoor_sessions")
    .update({ logout_at: new Date().toISOString() })
    .eq("sub", sub);
  await audit({
    userId: binding.user_id,
    userName: "Casdoor back-channel logout",
    action: "casdoor.backchannel_logout",
    resourceId: binding.user_id,
    details: `sub ${sub}`,
  });
  return true;
}
