import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { getAccountAuthFlags } from "@/lib/account/authFlags.server";

describe("getAccountAuthFlags", () => {
  it("defaults to off", () => {
    expect(getAccountAuthFlags({} as NodeJS.ProcessEnv)).toEqual({ password: false, google: false, microsoft: false });
  });
  it("turns on only for true/1", () => {
    const env = { ACCOUNT_AUTH_GOOGLE_ENABLED: "true", ACCOUNT_AUTH_PASSWORD_ENABLED: "yes", ACCOUNT_AUTH_MICROSOFT_ENABLED: "1" } as unknown as NodeJS.ProcessEnv;
    expect(getAccountAuthFlags(env)).toEqual({ password: false, google: true, microsoft: true });
  });
});
