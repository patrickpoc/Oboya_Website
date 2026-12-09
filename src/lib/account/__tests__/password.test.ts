import { describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
vi.mock("server-only", () => ({}));
import { checkPassword, isPasswordBreached } from "@/lib/account/password.server";
import { passwordStrength } from "@/lib/account/password-rules";
import { accountCallbackUrl } from "@/lib/account/oauth";

const sha = (p: string) => createHash("sha1").update(p).digest("hex").toUpperCase();
const range = (p: string) => (async (url: string | URL | Request) => {
  expect(String(url)).toBe(`https://api.pwnedpasswords.com/range/${sha(p).slice(0, 5)}`);
  return new Response(`0018A45C4D1DEF81644B54AB7F969B88D65:0\n${sha(p).slice(5)}:42\n`);
}) as unknown as typeof fetch;

describe("password policy", () => {
  it("sends only the 5-char hash prefix and detects breaches", async () => {
    expect(await isPasswordBreached("correct horse battery", range("correct horse battery"))).toBe(true);
  });
  it("padding rows with count 0 are not breaches", async () => {
    const f = (async () => new Response(`${sha("x").slice(5)}:0\n`)) as unknown as typeof fetch;
    expect(await isPasswordBreached("x", f)).toBe(false);
  });
  it("fails open when HIBP is down", async () => {
    const f = (async () => { throw new Error("net"); }) as unknown as typeof fetch;
    expect(await checkPassword("a-long-enough-password", f)).toBeNull();
  });
  it("enforces length only, no composition rules", async () => {
    const ok = (async () => new Response("")) as unknown as typeof fetch;
    expect(await checkPassword("short", ok)).toBe("tooShort");
    expect(await checkPassword("alllowercaseletters", ok)).toBeNull();
    expect(await checkPassword("x".repeat(129), ok)).toBe("tooLong");
    expect(await checkPassword("correct horse battery", range("correct horse battery"))).toBe("breached");
  });
});

describe("accountCallbackUrl (S20)", () => {
  it("pins our origin and allow-lists next", () => {
    expect(accountCallbackUrl("https://x.test", "/en/shop", "en")).toBe("https://x.test/auth/account/callback?next=%2Fen%2Fshop");
    expect(accountCallbackUrl("https://x.test", "https://evil.com", "en")).toBe("https://x.test/auth/account/callback?next=%2Fen%2Faccount");
  });
});

describe("passwordStrength hint", () => {
  it("is length based", () => {
    expect(passwordStrength("short")).toBe("short");
    expect(passwordStrength("ninechars1")).toBe("ok");
    expect(passwordStrength("a-much-longer-passphrase")).toBe("strong");
  });
});
