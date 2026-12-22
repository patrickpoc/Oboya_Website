import { describe, expect, it } from "vitest";
import {
  DEFAULT_LEGAL_PAGE_SETTINGS as D,
  localizeLegalPage,
  normalizeLegalPageSettings,
} from "@/lib/cms/repositories/legal-pages-repository";
import { TERMS_SECTIONS, getTermsDocument } from "@/content/terms-of-use";
import { getPrivacyDocument } from "@/content/privacy-policy";

describe("legal page defaults", () => {
  it("match the current static content for every locale", () => {
    expect(D.terms.locales.en.sections).toEqual(TERMS_SECTIONS);
    expect(D.terms.locales["zh-CN"].sections).toEqual(getTermsDocument("zh-CN").sections);
    expect(D.privacy.locales["pt-BR"].sections).toEqual(getPrivacyDocument("pt-BR").sections);
    expect(D.privacy.locales.es.intro).toEqual([]);
    expect(normalizeLegalPageSettings("terms", undefined)).toEqual(D.terms);
    expect(normalizeLegalPageSettings("privacy", undefined)).toEqual(D.privacy);
  });
});

describe("legal translations", () => {
  const ids = (sections: { id?: string; blocks: { type: string }[] }[]) =>
    sections.map((s) => [s.id ?? null, s.blocks.map((b) => b.type).join(",")]);

  it("serve the right document per locale with matching structure", () => {
    expect(getTermsDocument("es").heroTitle).toBe("Términos de Uso");
    expect(getTermsDocument("zh-CN").heroTitle).toBe("使用条款");
    expect(getTermsDocument("pt-BR").heroTitle).toBe(getTermsDocument("en").heroTitle);
    expect(getPrivacyDocument("es").heroTitle).toBe("Política de Privacidad");
    expect(getPrivacyDocument("zh-CN").heroTitle).toBe("隐私政策");
    expect(getPrivacyDocument("es").intro).toBeUndefined();
    for (const l of ["es", "zh-CN"]) {
      expect(ids(getTermsDocument(l).sections)).toEqual(ids(getTermsDocument("en").sections));
      expect(ids(getPrivacyDocument(l).sections)).toEqual(ids(getPrivacyDocument("en").sections));
      expect(getTermsDocument(l).intro).toHaveLength(getTermsDocument("en").intro.length);
    }
  });
});

describe("normalizeLegalPageSettings", () => {
  it("keeps edits, drops empty/invalid sections and blocks, falls back blank locales", () => {
    const out = normalizeLegalPageSettings("terms", {
      locales: {
        en: {
          heroTitle: "T",
          updated: "  ",
          intro: ["a", " ", 3],
          sections: [
            { title: "S1", blocks: [{ type: "p", text: "x" }, { type: "ul", items: ["a", ""] }, { type: "ul", items: [] }, { type: "script", text: "<b>" }, { type: "contact" }] },
            { title: " ", blocks: [] },
          ],
        },
        es: { sections: [] },
      },
      contact: { company: "", website: "https://x.test" },
    });
    expect(out.locales.en.heroTitle).toBe("T");
    expect(out.locales.en.updated).toBe(D.terms.locales.en.updated);
    expect(out.locales.en.intro).toEqual(["a"]);
    expect(out.locales.en.sections).toEqual([
      { title: "S1", blocks: [{ type: "p", text: "x" }, { type: "ul", items: ["a"] }, { type: "contact" }] },
    ]);
    expect(out.locales.es.sections).toEqual(D.terms.locales.es.sections);
    expect(out.contact.company).toBe(D.terms.contact.company);
    expect(out.contact.website).toBe("https://x.test");
  });

  it("localizes with en fallback for unknown locales", () => {
    expect(localizeLegalPage(D.privacy, "pt-BR").heroTitle).toBe("Política de Privacidade");
    expect(localizeLegalPage(D.privacy, "fr").heroTitle).toBe(D.privacy.locales.en.heroTitle);
    expect(localizeLegalPage(D.privacy, "en").contact).toEqual(D.privacy.contact);
  });
});

describe("legal page hardening", () => {
  it("keeps sanitized section ids and drops invalid ones", () => {
    const out = normalizeLegalPageSettings("privacy", {
      locales: { en: { sections: [{ id: "recruitment", title: "A", blocks: [] }, { id: "Bad Id!", title: "B", blocks: [] }] } },
    });
    expect(out.locales.en.sections[0].id).toBe("recruitment");
    expect(out.locales.en.sections[1].id).toBeUndefined();
    expect(D.privacy.locales.en.sections.some((s) => s.id === "recruitment")).toBe(true);
  });

  it("validates contact website/email and ignores client updatedAt", () => {
    const bad = normalizeLegalPageSettings("terms", {
      contact: { website: "https://u:p@evil.test", privacyEmail: "a@b.c?x=1" },
      updatedAt: "2000-01-01",
    });
    expect(bad.contact.website).toBe(D.terms.contact.website);
    expect(bad.contact.privacyEmail).toBe(D.terms.contact.privacyEmail);
    expect(bad.updatedAt).toBe("");
    expect(normalizeLegalPageSettings("terms", { contact: { website: "javascript:x" } }).contact.website).toBe(D.terms.contact.website);
    expect(normalizeLegalPageSettings("terms", { contact: { website: "https://ok.test", privacyEmail: "me@ok.test" } }).contact).toMatchObject({ website: "https://ok.test", privacyEmail: "me@ok.test" });
  });
});
