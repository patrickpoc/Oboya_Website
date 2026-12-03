import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildAuthorizeUrl,
  createOAuthState,
  createPkceChallenge,
  safeEqual,
} from "../pkce";
import { evaluateCasdoorPolicy } from "../policy";
import { fetchCasdoorProfile, mapCasdoorProfile } from "../profile";


describe("Casdoor OAuth helpers", () => {
  it("uses the RFC 7636 S256 challenge vector", () => {
    expect(createPkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
    );
  });

  it("builds an authorize URL with PKCE and standard OIDC scopes", () => {
    const url = new URL(
      buildAuthorizeUrl(
        {
          authorizeUrl: "https://oboss.psorai.eu.org/login/oauth/authorize",
          clientId: "website-client",
          redirectUri: "https://www.oboya.example/api/auth/casdoor/callback",
        },
        { state: "state-123", codeChallenge: "challenge-456", nonce: "nonce-789" }
      )
    );
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toBe("openid profile email");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("state")).toBe("state-123");
    expect(url.searchParams.get("nonce")).toBe("nonce-789");
    expect(url.searchParams.get("redirect_uri")).toBe("https://www.oboya.example/api/auth/casdoor/callback");
  });

  it("creates distinct opaque states and compares them safely", () => {
    const a = createOAuthState();
    const b = createOAuthState();
    expect(a).not.toBe(b);
    expect(safeEqual(a, a)).toBe(true);
    expect(safeEqual(a, b)).toBe(false);
    expect(safeEqual(a, null)).toBe(false);
  });
});

describe("Casdoor profile mapping", () => {
  it("maps standard OIDC claims", () => {
    expect(
      mapCasdoorProfile({
        sub: "7a6b4a8a-b731-48da-bc44-36ae27338817",
        email: "Alice@Example.COM",
        name: "Alice Chen",
        picture: "https://example.com/a.png",
      })
    ).toEqual({
      sub: "7a6b4a8a-b731-48da-bc44-36ae27338817",
      email: "alice@example.com",
      emailVerified: false,
      displayName: "Alice Chen",
      avatar: "https://example.com/a.png",
      title: null,
      country: null,
      countryCode: null,
      location: null,
      phone: null,
      region: null,
      company: null,
      casdoorType: null,
      casdoorTags: [],
      casdoorRoles: [],
      organization: null,
    });
  });

  it("falls back to the Casdoor account endpoint and imports country/title", () => {
    expect(
      mapCasdoorProfile(
        { sub: "sub-2", address: "Shanghai" },
        {
          email: "bob@example.com",
          displayName: "Bob",
          title: "Sales Manager",
          location: "Shanghai",
          region: "Shanghai",
          countryCode: "CN",
          phone: "+86 138 0000 0000",
          affiliation: "Oboya Horticulture",
          type: "normal-user",
          tag: "employee,vip",
          roles: ["sales", "manager"],
          owner: "oboya",
        }
      )
    ).toEqual({
      sub: "sub-2",
      email: "bob@example.com",
      emailVerified: false,
      displayName: "Bob",
      avatar: null,
      title: "Sales Manager",
      country: "Shanghai",
      countryCode: "CN",
      location: "Shanghai",
      phone: "+86 138 0000 0000",
      region: "Shanghai",
      company: "Oboya Horticulture",
      casdoorType: "normal-user",
      casdoorTags: ["employee", "vip"],
      casdoorRoles: ["sales", "manager"],
      organization: "oboya",
    });
  });

  it("maps custom signup properties and normalizes the country code", () => {
    expect(
      mapCasdoorProfile({
        sub: "sub-4",
        email: "dan@example.com",
        properties: { country: "China", phone: "123456789", company: "OBOYA Design Studio" },
      })
    ).toMatchObject({
      country: "China",
      countryCode: "CN",
      phone: "123456789",
      company: "OBOYA Design Studio",
    });
  });

  it("does not fall back from sub to the account id or name", () => {
    expect(() => mapCasdoorProfile({ email: "x@oboya.cc" }, { id: "acc-1", name: "x" })).toThrow(/sub/);
  });

  it("only trusts email_verified when it is literally true", () => {
    expect(mapCasdoorProfile({ sub: "s", email: "a@b.co", email_verified: "true" }).emailVerified).toBe(false);
    expect(mapCasdoorProfile({ sub: "s", email: "a@b.co", email_verified: true }).emailVerified).toBe(true);
  });

  it("rejects a profile without an email", () => {
    expect(() => mapCasdoorProfile({ sub: "sub-3" })).toThrow(/email/i);
  });
});

describe("Casdoor profile fetch", () => {
  afterEach(() => vi.unstubAllGlobals());
  const endpoints = {
    userinfoUrl: "https://oboss.psorai.eu.org/api/userinfo",
    accountUrl: "https://oboss.psorai.eu.org/api/get-account",
  };
  const stub = (userinfo: unknown, account: unknown, accountStatus = 200) =>
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) =>
        Promise.resolve(
          new Response(JSON.stringify(url.includes("userinfo") ? userinfo : account), {
            status: url.includes("userinfo") ? 200 : accountStatus,
            headers: { "Content-Type": "application/json" },
          })
        )
      )
    );

  it("fills missing userinfo claims from the verified ID token, header-only token", async () => {
    stub({ sub: "sub-9" }, { type: "normal-user" });
    const profile = await fetchCasdoorProfile(endpoints, "access-token", {
      sub: "sub-9",
      email: "carol@oboya.cc",
      name: "Carol",
    });
    expect(profile).toMatchObject({ sub: "sub-9", email: "carol@oboya.cc", displayName: "Carol" });
    const calls = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls;
    for (const [url, init] of calls) {
      expect(String(url)).not.toContain("accessToken");
      expect(init.headers).toEqual({ Authorization: "Bearer access-token" });
    }
  });

  it("rejects a userinfo subject that differs from the ID token", async () => {
    stub({ sub: "someone-else", email: "x@oboya.cc" }, {});
    await expect(
      fetchCasdoorProfile(endpoints, "t", { sub: "sub-9", email: "carol@oboya.cc" })
    ).rejects.toThrow(/subject/);
  });

  it("fails closed when the account lookup fails", async () => {
    stub({ sub: "sub-9", email: "carol@oboya.cc" }, { status: "error" }, 500);
    await expect(fetchCasdoorProfile(endpoints, "t", { sub: "sub-9" })).rejects.toThrow(/profile request failed/);
  });
});

describe("Casdoor employee policy", () => {
  const envKeys = [
    "CASDOOR_ALLOWED_EMAIL_DOMAINS",
    "CASDOOR_ALLOWED_USER_TYPES",
    "CASDOOR_FORBIDDEN_USER_TAGS",
    "CASDOOR_ALLOWED_ORGANIZATIONS",
  ] as const;
  const original: Record<string, string | undefined> = Object.fromEntries(
    envKeys.map((key) => [key, process.env[key]])
  );

  afterEach(() => {
    for (const key of envKeys) {
      const value = original[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const profile = {
    ...mapCasdoorProfile({
      sub: "employee-1",
      email: "alice@oboya.cc",
      name: "Alice",
    }),
    casdoorType: "normal-user",
    organization: "oboya",
  };

  it("rejects non-employee Casdoor account types by default", () => {
    delete process.env.CASDOOR_ALLOWED_USER_TYPES;
    expect(evaluateCasdoorPolicy({ ...profile, casdoorType: "guest-user" })).toMatchObject({
      allowed: false,
      code: "account_type",
    });
    expect(evaluateCasdoorPolicy({ ...profile, casdoorType: "normal-user" })).toEqual({
      allowed: true,
    });
  });

  it("rejects guest tags by default and can be disabled explicitly", () => {
    const guest = { ...profile, casdoorTags: ["guest-user"] };
    delete process.env.CASDOOR_FORBIDDEN_USER_TAGS;
    expect(evaluateCasdoorPolicy(guest)).toMatchObject({ allowed: false, code: "account_type" });
    process.env.CASDOOR_FORBIDDEN_USER_TAGS = "";
    expect(evaluateCasdoorPolicy(guest)).toEqual({ allowed: true });
  });

  it("refuses every organization on a hosted runtime without an allowlist", () => {
    delete process.env.CASDOOR_ALLOWED_ORGANIZATIONS;
    vi.stubEnv("VERCEL", "1");
    try {
      expect(evaluateCasdoorPolicy(profile)).toMatchObject({ allowed: false, code: "organization" });
      process.env.CASDOOR_ALLOWED_ORGANIZATIONS = "oboya";
      expect(evaluateCasdoorPolicy(profile)).toEqual({ allowed: true });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("rejects email domains outside the allowlist", () => {
    process.env.CASDOOR_ALLOWED_EMAIL_DOMAINS = "oboya.cc, oboya-horticulture.com";
    expect(evaluateCasdoorPolicy({ ...profile, email: "buyer@customer.com" })).toMatchObject({
      allowed: false,
      code: "email_domain",
    });
    expect(evaluateCasdoorPolicy(profile)).toEqual({ allowed: true });
  });

  it("rejects organizations outside the allowlist", () => {
    process.env.CASDOOR_ALLOWED_ORGANIZATIONS = "oboya";
    expect(evaluateCasdoorPolicy({ ...profile, organization: "customers" })).toMatchObject({
      allowed: false,
      code: "organization",
    });
    expect(evaluateCasdoorPolicy({ ...profile, organization: "oboya" })).toEqual({ allowed: true });
  });
});
