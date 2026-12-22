import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { getFooterNavigation, getMainNavigation } from "@/constants/navigation";
import { siteConfig } from "@/constants/site";
import {
  defaultFooterSettings,
  findFooterInvalidLinks,
  localizeFooter,
  normalizeFooterSettings,
} from "@/lib/cms/repositories/footer-repository";
import {
  defaultHeaderSettings,
  findHeaderInvalidLinks,
  localizeHeader,
  normalizeHeaderSettings,
} from "@/lib/cms/repositories/header-repository";
import { sanitizeChromeHref } from "@/lib/cms/repositories/site-chrome-shared";

const LOCALES = ["en", "pt-BR", "es", "zh-CN"] as const;
const messages = (locale: string) => {
  const read = (f: string) => JSON.parse(readFileSync(`messages/${locale}/${f}.json`, "utf8"));
  const nav = read("nav");
  const footer = read("footer");
  return { nav, footer, t: (key: string) => (key.startsWith("nav.") ? nav[key.slice(4)] : footer[key.slice(7)]) };
};

describe("defaults equal the current hard-coded site", () => {
  for (const locale of LOCALES) {
    it(`header in ${locale}`, () => {
      const { t } = messages(locale);
      const h = localizeHeader(defaultHeaderSettings(), locale);
      const main = getMainNavigation(t);
      const byHref = (hrefs: string[]) =>
        hrefs.map((href) => main.find((i) => i.href === href)!).map((i) => [i.label, i.href]);
      expect(h.leftLinks.map((l) => [l.label, l.href])).toEqual(byHref(["/solutions", "/about"]));
      expect(h.rightLinks.map((l) => [l.label, l.href])).toEqual(byHref(["/faqs", "/shop"]));
      expect(h.menuLinks.map((l) => l.href)).toEqual([
        "/", "/about", "/solutions", "/case-studies", "/innovation-with-purpose", "/oboya-terra", "/blog", "/news", "/work", "/contact",
      ]);
      const labels = h.menuLinks.map((l) => l.label);
      expect(labels.filter((_, i) => h.menuLinks[i].href !== "/oboya-terra")).toEqual(
        ["home", "aboutUs", "solutions", "caseStudies", "innovationWithPurpose", "blog", "newsroom", "joinUs", "contactUs"].map(
          (k) => t(`nav.${k}`)
        )
      );
      expect(labels[h.menuLinks.findIndex((l) => l.href === "/oboya-terra")]).toBe("Oboya Terra");
      expect(h.cta).toEqual({ label: t("nav.contact"), shortLabel: t("footer.contact"), href: "/contact" });
      expect(h.shopCta?.href).toBe("/shop");
      expect(localizeHeader(defaultHeaderSettings(), "pt-BR").shopCta).toEqual({ label: "Loja", shortLabel: "Loja", href: "/shop" });
      expect(h.logoImage).toBe("");
    });

    it(`footer in ${locale}`, () => {
      const { t } = messages(locale);
      const nav = getFooterNavigation(t);
      const f = localizeFooter(defaultFooterSettings(), locale);
      const pairs = (l: { label: string; href: string }[]) => l.map((x) => [x.label, x.href]);
      expect(f.columns.map((c) => c.title)).toEqual([t("footer.company"), t("footer.resources"), t("footer.shopSection")]);
      expect(f.columns.map((c) => pairs(c.links))).toEqual([nav.company, nav.resources, nav.shop].map(pairs));
      expect(pairs(f.legalLinks)).toEqual(pairs(nav.legal));
      expect(f.cookieSettings).toBe(t("footer.cookieSettings"));
      expect(f.adminLogin).toBeNull(); // hidden by default (launch)
      expect(localizeFooter({ ...defaultFooterSettings(), adminLogin: { ...defaultFooterSettings().adminLogin, enabled: true } }, locale).adminLogin).toBe(t("footer.adminLogin"));
      expect(f.rights).toBe(t("footer.rights"));
      expect(f.companyName).toBe(siteConfig.name);
      expect(f.email).toBe(siteConfig.company.email);
      expect(f.social.map((s) => [s.network, s.url])).toEqual([
        ["linkedin", siteConfig.social.linkedin],
        ["instagram", siteConfig.social.instagram],
      ]);
      expect(f.offices).toEqual([]);
      expect(f.phone).toBe("");
    });
  }
});

describe("backwards-compatible normalize", () => {
  it("empty or legacy input yields the defaults", () => {
    const { updatedAt: _a, ...h } = normalizeHeaderSettings({ unknown: 1 });
    const { updatedAt: _b, ...hd } = defaultHeaderSettings();
    expect(h).toEqual(hd);
    const { updatedAt: _c, ...f } = normalizeFooterSettings(null);
    const { updatedAt: _d, ...fd } = defaultFooterSettings();
    expect(f).toEqual(fd);
  });

  it("keeps authored lists (including removals) and falls back per locale", () => {
    const h = normalizeHeaderSettings({
      leftLinks: [{ id: "left-about", label: { en: "Who we are" }, href: "/about" }],
      rightLinks: [],
      cta: { enabled: false, href: "/shop" },
    });
    expect(h.leftLinks).toHaveLength(1);
    expect(h.leftLinks[0].label.en).toBe("Who we are");
    expect(h.leftLinks[0].label.es).toBe("Nosotros");
    expect(h.rightLinks).toEqual([]);
    expect(h.cta.enabled).toBe(false);
    expect(h.cta.label.en).toBe("Contact Us");
    // back-compat: saved header without shopCta gets the default
    expect(h.shopCta.enabled).toBe(true);
    expect(h.shopCta.href).toBe("/shop");
    expect(h.shopCta.label["zh-CN"]).toBe("商店");
  });

  it("blank email hides it, absent email keeps the default", () => {
    expect(normalizeFooterSettings({ email: "" }).email).toBe("");
    expect(normalizeFooterSettings({}).email).toBe(siteConfig.company.email);
  });

  it("strips markup, drops unsafe links, unknown networks and non-https social urls", () => {
    const f = normalizeFooterSettings({
      companyName: "<b>Oboya</b>",
      social: [
        { network: "facebook", url: "https://facebook.com/oboya" },
        { network: "myspace", url: "https://myspace.com/x" },
        { network: "x", url: "http://x.com/oboya" },
        { network: "youtube", url: "javascript:alert(1)" },
      ],
      legalLinks: [
        { label: { en: "Ok" }, href: "/privacy" },
        { label: { en: "Bad" }, href: "javascript:alert(1)" },
      ],
    });
    expect(f.companyName).toBe("b Oboya /b");
    expect(f.social.map((s) => s.network)).toEqual(["facebook"]);
    expect(f.legalLinks.map((l) => l.label.en)).toEqual(["Ok"]);
  });

  it("only accepts /uploads, /assets or Supabase-hosted logos", () => {
    expect(normalizeHeaderSettings({ logoImage: "https://evil.example/a.png" }).logoImage).toBe("");
    expect(normalizeHeaderSettings({ logoImage: "/assets/logo.png" }).logoImage).toBe("/assets/logo.png");
  });
});

describe("link validation", () => {
  it("accepts internal, https, mailto and tel", () => {
    for (const ok of ["/about", "https://example.com/a?b=1", "mailto:info@oboya.com", "tel:+8618669728621"]) {
      expect(sanitizeChromeHref(ok)).toBe(ok);
    }
  });
  it("rejects everything else", () => {
    for (const bad of ["//evil.com", "/\\evil", "http://example.com", "javascript:alert(1)", "data:text/html,x", "mailto:not-an-email", "tel:abc", "/a b", ""]) {
      expect(sanitizeChromeHref(bad)).toBe("");
    }
    expect(sanitizeChromeHref("/about", { httpsOnly: true })).toBe("");
    expect(sanitizeChromeHref("https://user:pw@example.com/a")).toBe("");
    expect(sanitizeChromeHref("https://user@example.com", { httpsOnly: true })).toBe("");
  });
  it("reports the invalid paths of a save payload", () => {
    expect(findHeaderInvalidLinks({ leftLinks: [{ href: "/ok", label: { en: "A" } }, { href: "ftp://x", label: { en: " " } }], cta: { href: "nope" } })).toEqual([
      "leftLinks.1.href",
      "leftLinks.1.label",
      "cta.href",
    ]);
    expect(findHeaderInvalidLinks({ cta: { enabled: false, href: "" } })).toEqual([]);
    expect(findHeaderInvalidLinks({ shopCta: { href: "nope" } })).toEqual(["shopCta.href"]);
    expect(findHeaderInvalidLinks({ shopCta: { enabled: false, href: "" } })).toEqual([]);
    const bad = findFooterInvalidLinks({
      social: [{ network: "x", url: "http://x.com" }, { network: "nope", url: "https://a.com" }],
      columns: [{ title: { en: "" }, links: [{ href: "/ok", label: { en: "x" } }, { href: "bad", label: { en: "x" } }] }],
      email: "nope",
      offices: [{ phone: "abc" }],
    });
    expect(bad).toEqual([
      "social.0.url",
      "social.1.network",
      "columns.0.title",
      "columns.0.links.1.href",
      "email",
      "offices.0.name",
      "offices.0.phone",
    ]);
  });
});
