import { afterEach, describe, expect, it, vi } from "vitest";
import { createServiceClient, isServiceRoleConfigured } from "../admin";
import { getSupabaseEnv, isSupabaseConfigured } from "../env";

describe("OBOYA_E2E_OFFLINE kill switch", () => {
  afterEach(() => vi.unstubAllEnvs());

  function stubConfigured(offline: string) {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.test");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service");
    vi.stubEnv("OBOYA_E2E_OFFLINE", offline);
  }

  it("reports configured when not offline", () => {
    stubConfigured("");
    expect(isSupabaseConfigured()).toBe(true);
    expect(isServiceRoleConfigured()).toBe(true);
  });

  it("reports unconfigured and blocks clients when offline", () => {
    stubConfigured("1");
    expect(isSupabaseConfigured()).toBe(false);
    expect(isServiceRoleConfigured()).toBe(false);
    expect(() => getSupabaseEnv()).toThrow();
    expect(() => createServiceClient()).toThrow(/OBOYA_E2E_OFFLINE/);
  });
});
