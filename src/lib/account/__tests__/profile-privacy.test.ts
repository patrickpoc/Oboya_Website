import { describe, expect, it } from "vitest";
import { getCountryRule } from "@/lib/account/countries";
import { isPrivacyOutdated, isRecentLogin } from "@/lib/account/privacy.shared";
import { parseProfileInput } from "@/lib/account/profile.shared";

describe("parseProfileInput", () => {
  const br = getCountryRule("BR");
  it("normalizes phone to E.164 and trims the name", () => {
    expect(parseProfileInput(br, { fullName: "  Ana   Lima ", phone: "+55 (11) 91234-5678" })).toEqual({
      ok: true, value: { full_name: "Ana Lima", phone_e164: "+5511912345678" },
    });
  });
  it("rejects a phone outside the country calling code, bad locale and non-boolean flags", () => {
    expect(parseProfileInput(br, { phone: "+1 202 555 0100" })).toEqual({ ok: false, fields: ["phone"] });
    expect(parseProfileInput(br, { locale: "fr" })).toEqual({ ok: false, fields: ["locale"] });
    expect(parseProfileInput(br, { notifyMessages: "yes" })).toEqual({ ok: false, fields: ["notifyMessages"] });
  });
  it("leaves absent keys untouched (partial update never nulls the phone)", () => {
    expect(parseProfileInput(br, { fullName: "Ana" })).toEqual({ ok: true, value: { full_name: "Ana" } });
    expect(parseProfileInput(br, {})).toEqual({ ok: true, value: {} });
  });
  it("empty values clear the field and never touch protected columns", () => {
    const r = parseProfileInput(br, { fullName: "", phone: "", marketingOptIn: true, countryCode: "US", locale: "es", notifyMessages: false });
    expect(r).toEqual({ ok: true, value: { full_name: null, phone_e164: null, locale: "es", notify_messages: false } });
  });
});

describe("privacy helpers", () => {
  it("flags stored versions older than the current notice", () => {
    expect(isPrivacyOutdated(null, "2026-12-09")).toBe(true);
    expect(isPrivacyOutdated("2026-10-20", "2026-12-09")).toBe(true);
    expect(isPrivacyOutdated("2026-12-09", "2026-12-09")).toBe(false);
  });
  it("accepts only recent sign-ins", () => {
    const now = Date.parse("2026-12-09T12:00:00Z");
    expect(isRecentLogin("2026-12-09T11:50:00Z", now)).toBe(true);
    expect(isRecentLogin("2026-12-09T11:00:00Z", now)).toBe(false);
    expect(isRecentLogin(undefined, now)).toBe(false);
  });
});
