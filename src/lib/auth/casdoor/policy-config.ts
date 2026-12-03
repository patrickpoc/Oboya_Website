/**
 * Non-secret Casdoor employee policy settings. Kept separate from config.ts so
 * pure policy helpers can be unit tested without loading the server-only
 * configuration module that holds the client secret.
 */
import { isHostedRuntime } from "@/lib/security/runtime";

function envList(name: string, fallback: readonly string[]): string[] {
  const raw = process.env[name];
  if (raw === undefined) return [...fallback];
  return raw
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

/** Cheap pre-filter; an empty list disables the restriction. */
export function getCasdoorAllowedEmailDomains(): string[] {
  return envList("CASDOOR_ALLOWED_EMAIL_DOMAINS", []);
}

/** Casdoor user `type`; self-service signup normally gets `normal-user`. */
export function getCasdoorAllowedUserTypes(): string[] {
  return envList("CASDOOR_ALLOWED_USER_TYPES", ["normal-user"]);
}

/**
 * Casdoor's real guest marker is the user `tag`: auto-created guests have
 * Type=normal-user but Tag=guest-user. Blocked by default; set the variable
 * to an empty value to disable.
 */
export function getCasdoorForbiddenUserTags(): string[] {
  return envList("CASDOOR_FORBIDDEN_USER_TAGS", ["guest-user"]);
}

/** Returns the offending tag, or null when no tag is forbidden. */
export function findForbiddenCasdoorTag(tags: string[]): string | null {
  const forbidden = getCasdoorForbiddenUserTags();
  if (forbidden.length === 0) return null;
  for (const tag of tags) {
    const normalized = tag.trim().toLowerCase();
    if (normalized && forbidden.includes(normalized)) return tag;
  }
  return null;
}

export function getCasdoorAllowedOrganizations(): string[] {
  return envList("CASDOOR_ALLOWED_ORGANIZATIONS", []);
}

function allowed(raw: string | null | undefined, allowlist: string[]): boolean {
  return allowlist.length === 0 || (Boolean(raw) && allowlist.includes(String(raw).toLowerCase()));
}

export function isCasdoorEmailAllowed(email: string): boolean {
  const domain = email.toLowerCase().split("@")[1] ?? "";
  return allowed(domain, getCasdoorAllowedEmailDomains());
}

export function isCasdoorUserTypeAllowed(type: string | null): boolean {
  return allowed(type, getCasdoorAllowedUserTypes());
}

export function isCasdoorOrganizationAllowed(organization: string | null): boolean {
  // Hosted deployments must name the allowed Casdoor organizations: an empty
  // list would admit every organization on a shared Casdoor instance.
  if (isHostedRuntime() && getCasdoorAllowedOrganizations().length === 0) return false;
  return allowed(organization, getCasdoorAllowedOrganizations());
}
