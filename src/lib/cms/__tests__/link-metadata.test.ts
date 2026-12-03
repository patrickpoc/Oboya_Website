import { describe, expect, it } from "vitest";
import { cleanText, decodeEntities, parseLinkMetadata } from "@/lib/cms/link-metadata";

const BASE = "https://www.example-news.com/article/1";

describe("parseLinkMetadata", () => {
  it("reads a full Open Graph head", () => {
    const html = `<!doctype html><html lang="en-US"><head>
      <meta property="og:title" content="Big &amp; Bold: Oboya &#8211; local">
      <meta property="og:description" content="  A  <b>short</b>\n summary ">
      <meta property="og:image" content="https://cdn.example.com/a.jpg">
      <meta property="og:site_name" content="Example Daily">
      <meta property="article:published_time" content="2026-09-09T10:00:00+02:00">
      <title>ignored</title></head><body><h1>x</h1></body></html>`;
    expect(parseLinkMetadata(html, BASE)).toEqual({
      title: "Big & Bold: Oboya – local",
      description: "A short summary",
      siteName: "Example Daily",
      publishedAt: "2026-09-09T08:00:00.000Z",
      language: "en-US",
      imageUrl: "https://cdn.example.com/a.jpg",
    });
  });

  it("falls back to <title>, hostname and nulls", () => {
    const m = parseLinkMetadata("<html><head><title>Only title</title></head>", BASE);
    expect(m).toMatchObject({ title: "Only title", description: "", siteName: "example-news.com", publishedAt: null, language: null, imageUrl: null });
  });

  it("applies precedence: og over twitter over title/description", () => {
    const html = `<head><meta name="twitter:title" content="TW"><meta name="description" content="D"><meta name="twitter:description" content="TD"><title>T</title></head>`;
    const m = parseLinkMetadata(html, BASE);
    expect(m.title).toBe("TW");
    expect(m.description).toBe("D");
  });

  it("reads datePublished from JSON-LD, including @graph, and survives bad JSON", () => {
    const bad = `<script type="application/ld+json">{oops</script>`;
    const good = `<script type="application/ld+json">{"@graph":[{"@type":"Article","datePublished":"2023-05-02"}]}</script>`;
    expect(parseLinkMetadata(`<head>${bad}${good}</head>`, BASE).publishedAt).toBe("2023-05-02T00:00:00.000Z");
    expect(parseLinkMetadata(`<head>${bad}</head>`, BASE).publishedAt).toBeNull();
  });

  it("falls back to <time datetime>", () => {
    expect(parseLinkMetadata(`<head><time datetime="2019-03-04"></time></head>`, BASE).publishedAt).toBe("2019-03-04T00:00:00.000Z");
  });

  it.each([
    ['<html lang="pt-BR"><head></head>', "pt-BR"],
    ['<html lang="es"><head></head>', "es"],
    ['<html lang="zh-CN"><head></head>', "zh-CN"],
    ['<html><head><meta property="og:locale" content="es_CO"></head>', "es_CO"],
  ])("detects language in %s", (html, lang) => {
    expect(parseLinkMetadata(html, BASE).language).toBe(lang);
  });

  it("resolves a relative og:image and rejects non-http schemes", () => {
    expect(parseLinkMetadata(`<head><meta property="og:image" content="/img/a.png"></head>`, BASE).imageUrl).toBe(
      "https://www.example-news.com/img/a.png"
    );
    expect(parseLinkMetadata(`<head><meta property="og:image" content="javascript:alert(1)"></head>`, BASE).imageUrl).toBeNull();
  });

  it("prefers og:image:secure_url", () => {
    const html = `<head><meta property="og:image" content="http://a/x.jpg"><meta property="og:image:secure_url" content="https://a/y.jpg"></head>`;
    expect(parseLinkMetadata(html, BASE).imageUrl).toBe("https://a/y.jpg");
  });

  it("works on a head truncated before </head> and ignores meta in the body", () => {
    expect(parseLinkMetadata(`<html><head><meta property="og:title" content="Cut"><meta pro`, BASE).title).toBe("Cut");
    expect(parseLinkMetadata(`<head></head><body><meta property="og:title" content="Body"></body>`, BASE).title).toBe("");
  });

  it("caps lengths and never returns tags", () => {
    const html = `<head><meta property="og:title" content="${"a".repeat(500)}"><meta property="og:description" content="&lt;script&gt;alert(1)&lt;/script&gt; ok"></head>`;
    const m = parseLinkMetadata(html, BASE);
    expect(m.title).toHaveLength(300);
    expect(m.description).not.toMatch(/[<>]/);
  });
});

describe("hostile input", () => {
  // Timing on shared CI/dev machines is noisy, so check how the cost GROWS
  // (linear ≈ 4x for 4x input; the old regex was quadratic ≈ 16x) plus a loose
  // absolute ceiling, instead of a tight wall-clock limit.
  it.each(["<meta ", "<title>", "<meta content='", "<script type='application/ld+json'>"])("%s repeated 200KB finishes fast", (unit) => {
    const time = (bytes: number) => {
      const html = `<html><head>${unit.repeat(Math.ceil(bytes / unit.length))}`;
      const start = performance.now();
      parseLinkMetadata(html, BASE);
      return Math.max(performance.now() - start, 1);
    };
    time(20_000); // warm-up
    const small = time(50_000);
    const large = time(200_000);
    expect(large).toBeLessThan(5000);
    expect(large / small).toBeLessThan(10);
  });
  it("strips angle brackets from text and language", () => {
    const m = parseLinkMetadata(`<html lang="e<n>"><head><meta property="og:title" content="a &lt; b &gt; c"></head>`, BASE);
    expect(m.title).not.toMatch(/[<>]/);
    expect(m.language ?? "").not.toMatch(/[<>]/);
  });
});

describe("text helpers", () => {
  it("decodes named and numeric entities, leaves unknown ones", () => {
    expect(decodeEntities("a&nbsp;b &eacute; &#x41; &#66; &bogus; &#0;")).toBe("a b é A B &bogus; ");
  });
  it("cleanText collapses whitespace", () => {
    expect(cleanText(" a \n\t b ", 10)).toBe("a b");
  });
});
