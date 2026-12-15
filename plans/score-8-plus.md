# Score 8+ — levar site institucional e shop acima de 8/10 nas avaliações externas

- status: draft
- requested: 2026-12-14 · by: Patrick (via orquestrador) · branch `feat/feedback-dec-2026` (PR #18)
- base: relatório de avaliação de 2026-12-14 (`scratchpad/eval/report.md`), feedbacks originais ChatGPT/Gemini, `plans/feedback-dec-2026.md`

## Goal
Hoje: site 6.9 (ChatGPT) / 7.0 (Gemini) / 7.0 (Claude); shop 6.5 nos três. Meta: **> 8/10 nos dois, nos três avaliadores**. O plano separa o trabalho em três blocos: **(A)** técnico, dentro das restrições atuais (sem copy/layout institucional, sem admin salvo o estritamente necessário); **(B)** dados/conteúdo que o Patrick corrige no admin, com registro e campo exatos; **(C)** itens que exigem decisão porque tocam layout/copy institucional, política de preço ou admin — com opções, recomendação e impacto esperado. Conclusão honesta: **A sozinho leva o site a ~7.7 e o shop a ~7.2; só A+B+C(recomendado) passa de 8 com folga.** Os travões são navegação só em hambúrguer no desktop, preço/prazo escondidos, descrições de produto finas e fotografia genérica — nenhum é técnico.

## Contexto verificado no código (2026-12-14)
- **Canonical**: existe só onde há `alternates.canonical`: shop (`shopAlternates` em `/shop`, `/shop/c/**`, `/shop/page/[n]`, PDP), `blog/[slug]`, `news/**`, `work/**`, `oboya-terra`, `innovation-with-purpose`. **Falta** em `/` (`src/app/[locale]/page.tsx:27` só `languages`), `[...slug]` (about, contact, faqs, terms, privacy — `page.tsx:74`), `solutions/page.tsx:27`, `case-studies/page.tsx:18`, `case-studies/[slug]/page.tsx:33`, `blog/page.tsx` (sem `alternates` nenhum). `x-default` só no shop e nas categorias do sitemap.
- **hreflang**: `blog/[slug]` e `news/[slug]` têm canonical mas **não** `languages`; `blog/page.tsx` não tem nada.
- **JSON-LD**: só `Product`+`Offer`(quando há preço público)+`BreadcrumbList` na PDP (`src/lib/shop/product-jsonld.ts`), `BreadcrumbList` em listagens do shop (`ShopListingPage.tsx:39`) e `JobPosting`. **Nenhum** `Organization`, `WebSite`, `Article`, `FAQPage`, `ItemList`, nem breadcrumb nas páginas institucionais.
- **Meta description**: `[...slug]/page.tsx:47` usa `"${title} | Oboya Horticulture"` como default; contato tem esse mesmo texto gravado como default do CMS (`contact-page-defaults.ts:66`, teste `contact-page-settings.test.ts:26` fixa esse comportamento). Case study: `seo.description || excerpt || t("description")` — o registro avaliado não tem excerpt. Título do shop é só `"Shop"` (`shop.json:182`) e categoria é `"{category}"` (`shop.json:325`).
- **404**: `src/components/ui/not-found-page.tsx` — título em `EmptyTitle` (não é `<h1>`), imagem decorativa remota do Unsplash sem dimensões (CLS 0.127), `not-found.tsx` sem `metadata`.
- **401 anônimo**: `src/hooks/useAccountSummary.ts:38`, `components/checkout/useCheckoutAccount.ts:21`, `CompletenessCard.tsx:53` chamam `/api/account/me` sempre; a rota devolve 401 quando não há sessão (`route.ts:17`). Usado por `AccountMenu` no header do shop → aparece em toda página do shop.
- **Rede nunca ociosa no shop**: `HeroCarousel.tsx:92` troca de slide a cada `AUTO_MS` e cada slide carrega imagem nova via `next/image` → Playwright nunca atinge `networkidle`. Não há polling de API.
- **Hero da home**: `HeroMedia.tsx:229-239` — `<video>` sem `poster`, `preload="auto"` assim que a preferência de movimento é conhecida (também no mobile), e `HomeIntroGate` espera `play()` do vídeo quando `wantsVideo` (`HeroMedia.tsx:173-207`) antes de liberar a página → LCP mobile 1.99 s em dev.
- **Fontes**: `src/lib/fonts.ts` declara **14 arquivos TTF** (Neue Haas, incl. 7 itálicos e pesos 100/200/900) + 4 OTF; `next/font/local` pré-carrega todos → ~18 `<link rel=preload as=font>` por página.
- **Imagens**: `next.config.ts:114` `formats: ["image/webp"]` (AVIF desligado de propósito, custo Vercel). OG default 1024×640 (`layout.tsx:66`).
- **Cookie banner**: `CookieConsentBanner.tsx:43` — faixa fixa de largura total, `p-4 md:p-5`, 2 parágrafos + 2 botões.
- **Navbar**: `Navbar.tsx:160-179` — no desktop (`lg:`) só Shop + CTA + idioma; links principais só via `HeroMenuButton` (hambúrguer) em todas as variantes.
- **Elite Blu**: `case-studies-repository.ts` usa `c.slug` cru; não há `slugify` na leitura/gravação de case studies (`slugify` existe em `src/lib/cms/slugify.ts`, usado só em careers). O registro no CMS tem slug `"Elite Blu"` → link `/case-studies/Elite Blu` → 404.
- **Blog "bucket" / CN-WS-001 em Growing**: dados em Supabase (não há ocorrência no repo) → correção pelo dono no admin.
- **Internal linking**: `SolutionsCta.tsx:24` aponta para `/shop` genérico (CTA vem do CMS); case study não tem campo de produtos relacionados.
- **Contraste** (não testado pelo avaliador, mas falhará no axe): `#4DAF4E` (green) sobre branco ≈ 2.9:1 e `#009CD4` (blue-light) sobre branco ≈ 3.1:1 — abaixo de AA 4.5:1 para texto normal. Usos: "404" eyebrow, MOQ na PDP (`ProductDetailView.tsx:535`), link de privacidade do cookie banner (`CookieConsentBanner.tsx:57`), entre outros.
- **A11y**: `SiteLayout.tsx:20` tem `<main>`, mas não há link "pular para o conteúdo".
- **Ferramentas**: não há script Lighthouse nem axe no repo; e2e existentes em `e2e/shop-seo.spec.ts` (3 testes) e `e2e/smoke.spec.ts`.

## Tabela de projeção de notas (estimativa; "C" = só itens recomendados em C)

| Avaliador · alvo | Hoje | Após A | Após A+B | Após A+B+C(rec.) |
|---|---|---|---|---|
| ChatGPT · site | 6.9 | 7.5 | 7.8 | **8.3** |
| ChatGPT · shop | 6.5 | 7.1 | 7.6 | **8.2** |
| Gemini · site | 7.0 | 7.6 | 7.9 | **8.3** |
| Gemini · shop | 6.5 | 7.2 | 7.7 | **8.3** |
| Claude · site | 7.0 | 7.8 | 8.0 | **8.4** |
| Claude · shop | 6.5 | 7.3 | 7.8 | **8.3** |

Por área (ChatGPT site): SEO 6→8.5 (A); Product presentation 6.5→7 (A) →8 (B) ; Navigation 6.5→6.5 (A/B) →8 (C-D1); Homepage 7→7 →7.5 (B vídeo) →8 (C-D8 opcional); Visual 7→7.5 (B fotos); International 7→7.5 (A); Lead gen 7→7.5 (A/B) →8 (C-D4/D7). Claude: SEO 7→8.5 (A); Perf 7→8.5 (A fontes/vídeo); A11y 7.5→8.5 (A contraste/skip/404) ; Trust 6.5→7 (A) →8 (B). O que **não** chega a 8 sem C: Navigation (ChatGPT/Gemini), preço/prazo no shop (os três), cookie banner (Gemini/Claude, menor).

---

## Bloco A — técnico, dentro das restrições (executável já)

Colunas: Move = avaliador: área antes→depois · Esf = S/M/L · Par = paralelo.

| # | Item | Move | Esf | Risco | Arquivos / área | Agente | Par | Aceite e verificação |
|---|------|------|-----|-------|-----------------|--------|-----|----------------------|
| A1 | Helper `siteAlternates(locale, path)` → `{ canonical, languages: {4 locales, "x-default": en} }` e aplicar em **todas** as páginas institucionais: `/`, `[...slug]` (about/contact/faqs/terms/privacy), `solutions`, `case-studies` (+`[slug]`), `blog` (+`[slug]`), `news` (+`[slug]`), `work`, `oboya-terra`, `innovation-with-purpose`. Canonical sem query. | ChatGPT SEO 6→7.5; Gemini "Technical SEO" High; Claude SEO 7→8 | M | Baixo. Blog/news: canonical deve apontar para a seção correta (já resolvido via `isNewsPost`) | `src/lib/seo/alternates.ts` (novo, **shared — declarado p/ builder-site**), `src/app/[locale]/{page,[...slug]/page,solutions/page,case-studies/page,case-studies/[slug]/page,blog/page,blog/[slug]/page,news/page,news/[slug]/page}.tsx` + teste unitário do helper | builder-site | yes | `curl -s $H/en/{,about,contact,solutions,case-studies,blog,blog/<slug>,case-studies/<slug>}` → 1 `<link rel="canonical">` absoluto sem query, 4 `hreflang` + `x-default`; novo e2e `e2e/site-seo.spec.ts` cobre 8 rotas |
| A2 | JSON-LD `Organization` + `WebSite` no layout do locale (name, url, logo absoluto, `sameAs` de `siteConfig.social`, `contactPoint` email/telefone de `siteConfig.company`, `inLanguage`). `SearchAction` só se a listagem do shop aceitar query de busca na URL (verificar `url-state.ts`); senão omitir. | ChatGPT SEO →8; Gemini "Structured data" Med-High; Claude SEO →8.5; International 7→7.5 | S | Baixo. Escapar `<` (`serializeJsonLd` já existe em `src/lib/shop/product-jsonld.ts` → mover/duplicar util neutro em `src/lib/seo/jsonld.ts`) | `src/app/[locale]/layout.tsx`, `src/lib/seo/jsonld.ts` (novo) + teste | builder-site | yes | `curl $H/en` contém `"@type":"Organization"` e `"@type":"WebSite"`; Rich Results Test sem erros; `npm test` cobre builder |
| A3 | JSON-LD `Article` em `blog/[slug]` e `news/[slug]` (headline, datePublished/dateModified, image, author=Organization, publisher, mainEntityOfPage) e em `case-studies/[slug]` (`Article` com `about: Organization cliente`); `BreadcrumbList` em blog, news, case-studies, solutions, about, contact, faqs, work; `ItemList` em `/blog`, `/news`, `/case-studies`; `FAQPage` em `/faqs` a partir de `readFaqs()`. | Claude SEO →8.5; Gemini Structured data; ChatGPT SEO →8.5 | M | Baixo. FAQPage: Google limita rich result, mas avaliadores pontuam. Datas: usar `publishedAt`/`updatedAt` reais | `src/components/seo/JsonLd.tsx` (novo, server), páginas listadas, `src/lib/seo/jsonld.ts` | builder-site | no (depois de A2, mesmo `jsonld.ts`) | Cada rota devolve o tipo esperado no HTML (`grep -c application/ld+json`); Rich Results Test válido p/ Article, Breadcrumb, FAQ; teste unitário dos builders |
| A4 | Meta descriptions únicas sem copy nova: (a) `[...slug]`: fallback = primeiro parágrafo do corpo/hero do CMS (`heroBody` do contato, `settings.hero.*`/intro do about, intro de FAQs) truncado a 155 chars; só se vazio cai no `"${title} | Oboya"`. (b) Remover `"Contact Us | Oboya Horticulture"` do default `metaDescription` em `contact-page-defaults.ts` → vazio (o fallback (a) cobre) e ajustar `contact-page-settings.test.ts:26`. (c) Case study: `seo.description || excerpt || primeiras 155 chars de challenge/solution`. (d) Blog/news post: idem com `excerpt || body`. | ChatGPT SEO; Gemini "Metadata" Medium; Claude SEO | S | Baixo. (b) toca `src/lib/cms/**` (área admin) → builder-admin faz só o default+teste | `src/app/[locale]/[...slug]/page.tsx`, `case-studies/[slug]/page.tsx`, `blog/[slug]/page.tsx`, `news/[slug]/page.tsx`, `src/lib/seo/describe.ts` (novo: strip HTML + truncar) · **builder-admin**: `src/lib/cms/repositories/contact-page-defaults.ts`, `src/lib/cms/__tests__/contact-page-settings.test.ts` | builder-site (+ builder-admin p/ (b)) | yes (arquivos distintos) | `curl` de about/contact/faqs/case-study/blog → `<meta name="description">` ≠ `<title>`, 50–160 chars, sem HTML; teste do truncador |
| A5 | Títulos do shop: `shop.metaTitle` "Shop" → título descritivo B2B; `shop.metaDescription` (nova chave) usada em `/shop`; `shop.seo.categoryTitle` `{category}` → `"{category} — wholesale horticulture supplies"`; `shop.seo.categoryDescription` com `{count}` produtos e subcategorias. Cópia do shop está no escopo. | ChatGPT SEO (títulos fracos); Claude SEO | S | Baixo | `messages/en/shop.json`, `src/app/[locale]/shop/page.tsx`, `src/app/[locale]/shop/c/[category]/[[...sub]]/page.tsx` | builder-shop | yes | `curl $H/en/shop` e `/en/shop/c/growing/pots` → `<title>` ≠ "Shop | …" e ≠ "Pots | …"; `npm run i18n:check` |
| A6 | `ItemList` JSON-LD nas listagens do shop (`/shop`, `/shop/c/**`, paginadas) com os itens SSR da página (url, name, image, position). | Claude B2B/SEO; Gemini Structured data | S | Baixo | `src/components/shop/seo/ShopListingPage.tsx`, `src/lib/shop/product-jsonld.ts` (+ `buildItemListJsonLd` + teste) | builder-shop | yes | `curl $H/en/shop/c/growing/pots` → `"@type":"ItemList"` com ≥ 1 `ListItem`; teste unitário |
| A7 | Eliminar 401 anônimo: `/api/account/me` devolve **200** `{ signedIn: false, authFlags }` quando não há sessão (sem dados); clientes (`useAccountSummary`, `useCheckoutAccount`, `CompletenessCard`) tratam `signedIn:false` como `signedOut`; 401 mantido nos demais endpoints de conta. Alternativa (ver D11): cookie-dica não-httpOnly setado no login/logout para nem chamar a API. | Gemini "Shop engineering" Medium; ChatGPT shop (401); Claude B2B 7→7.5 | S | **Médio — toca `src/app/api/account/**` (auth) → security-reviewer obrigatório.** Garantir que a resposta anônima não expõe nada além de flags públicas | `src/app/api/account/me/route.ts`, `src/hooks/useAccountSummary.ts`, `src/components/checkout/useCheckoutAccount.ts`, `src/components/checkout/CompletenessCard.tsx` + testes | builder-shop | yes | Playwright: `/en/shop`, `/en/shop/compare`, `/en/checkout` deslogado → 0 mensagens de console com "401"; `curl -i $H/api/account/me` → 200 e corpo sem PII; logado continua 200 com perfil |
| A8 | Rede ociosa no shop: `HeroCarousel` pré-carrega todas as imagens dos slides no mount (poucas) e pausa o autoplay com `document.hidden`; nenhuma imagem nova após load. | Gemini "stop persistent polling"; Claude Perf | S | Baixo | `src/components/shop/home/HeroCarousel.tsx` | builder-shop | yes | Playwright `page.goto('/en/shop', {waitUntil:'networkidle'})` resolve em < 10 s em build de produção |
| A9 | 404 de verdade: `<h1>` no título (prop `as="h1"` em `EmptyTitle` ou `<h1>` direto), imagem decorativa local em `public/` com `width/height` (ou remover), `metadata: { title, robots: noindex }` em `[locale]/not-found.tsx`; reutilizar no `app/not-found.tsx`. | Claude A11y 7.5→8; gap nº 10 | S | Baixo. Sem copy nova (chaves `common.notFound*` existem) | `src/components/ui/not-found-page.tsx` (**shared UI — builder-site**), `src/app/[locale]/not-found.tsx`, `src/app/not-found.tsx`, `public/assets/404.jpg` (asset existente ou derivado do brand) | builder-site | yes | `curl -i $H/en/zzz` → 404, 1 `<h1>`, `noindex`; Playwright CLS da 404 < 0.05 desktop |
| A10 | Sitemap: `alternates.languages` (+`x-default`) em **todas** as entradas (hoje só categorias); `lastModified` real onde existe (`updatedAt` de posts/estudos/produtos se o modelo expõe; senão omitir em vez de `new Date()`); incluir `/faqs` se faltar. | Claude SEO; Gemini Technical SEO | S | Baixo | `src/app/sitemap.ts` + teste | builder-shop (arquivo já dele) | yes | `curl $H/sitemap.xml` → toda `<url>` tem 5 `xhtml:link`; nenhum `lastmod` igual à hora da requisição para páginas estáticas |
| A11 | Fontes: manter só pesos usados (auditar classes `font-*`/`font-display` — provável 300/400/500/700 display, 400/500/700 body), converter TTF/OTF → WOFF2 (conversão offline única, commit só dos `.woff2`; sem dependência nova), itálicos e pesos raros em `localFont` separado com `preload: false`. | Claude Perf 7→8 (Lighthouse "font display/payload"); ChatGPT nada direto | M | Médio: confirmar que a licença da brand font permite conversão p/ self-hosting (já é self-hosted). Zero mudança visual se os pesos usados forem mantidos | `src/lib/fonts.ts`, `src/fonts/**` | builder-site | yes | `curl $H/en \| grep -c 'rel="preload" as="font"'` ≤ 6; Lighthouse mobile prod: sem aviso de fontes; screenshot e2e da home idêntico |
| A12 | Hero vídeo da home: `poster` = imagem do hero; `preload="none"` até a imagem-poster carregar (ou até `requestIdleCallback`), `preload="metadata"` no mobile; `HomeIntroGate` marca hero pronto no `onLoad` da imagem (vídeo faz fade depois, sem bloquear a página). Mesmo visual, só ordem de carregamento. | Claude Perf (LCP home 2.0 s → < 1.5 s mobile); Gemini Performance | S | Baixo-médio: a intro termina ~0.3 s antes do vídeo começar — mudança perceptível mínima; se o Patrick preferir, manter gate e só mudar preload | `src/components/sections/HeroMedia.tsx`, `src/components/sections/HomePageBackdrop.tsx` (se precisar) | builder-site | yes | Lighthouse prod mobile `/en`: LCP ≤ 2.0 s, Performance ≥ 90; vídeo não aparece na cadeia crítica (`preload` ≠ auto no HTML inicial) |
| A13 | Contraste AA em componentes **não institucionais**: MOQ/valores em `text-oboya-green` sobre branco → `text-oboya-blue-dark` ou fundo `bg-oboya-green/10` + texto escuro; links em `text-oboya-blue-light` sobre branco → `text-oboya-blue`; "404" eyebrow. Rodar axe nas 10 páginas-chave e listar o restante (institucional) para D13. | Claude A11y 7.5→8.5 (contraste "não testado" vira testado e verde) | S | Baixo (só tokens `oboya-*`) | `src/components/shop/product/ProductDetailView.tsx`, `ProductCard.tsx`, `src/components/ui/not-found-page.tsx`, `CookieConsentBanner.tsx` (só cor do link) | builder-shop (shop) + builder-site (ui/privacy) | yes (arquivos distintos) | axe (via `npx @axe-core/cli` ou Lighthouse A11y) sem violação `color-contrast` nas rotas do shop; Lighthouse A11y ≥ 95 |
| A14 | Link "Skip to content" (sr-only até foco) + `id="main"` em `SiteLayout`; `aria-label` no `<footer>`; conferir um `<h1>` em `/shop/favorites`, `/shop/compare`, `/checkout`. | Claude A11y | S | Baixo | `src/components/layouts/SiteLayout.tsx`, `src/components/layouts/Footer.tsx`, `messages/en/common.json` | builder-site | yes | Tab no primeiro foco mostra o skip link; Lighthouse A11y ≥ 95 |
| A15 | Slug de case study resiliente: normalizar com `slugify()` na leitura pública e no `readCaseStudyBySlug` (aceitar cru e normalizado), `encodeURIComponent` no href da listagem. **Não** muda o admin; o registro ainda deve ser corrigido (B1). | Gemini "Content QA" High; Claude Trust 6.5→7 | S | Baixo. Área `src/lib/cms/**` → builder-admin | `src/lib/cms/repositories/case-studies-repository.ts`, `src/lib/cms/readers/index.ts` (se precisar), `src/components/case-studies/CaseStudiesPageContent.tsx` (href) + teste | builder-admin | yes | Registro com slug `"Elite Blu"` gera link `/en/case-studies/elite-blu` e a rota resolve (200); teste unitário |
| A16 | Copy da PDP (shop, em escopo): `shop.pdp.sharedInQuote` nas linhas Preço/Prazo → textos distintos: preço "Confirmed in your quotation" e prazo "Confirmed in your quotation — reply within 1 business day" (já existe benefício "Quote answered within 24 hours"); confirmar SLA em D7. | ChatGPT shop "explain why a country must be chosen"; Gemini Shop pricing (parcial) | S | Baixo | `messages/en/shop.json`, `src/components/shop/product/ProductDetailView.tsx` | builder-shop | no (mesmo arquivo que A13-shop → sequencial) | Texto novo visível na PDP; `i18n:check` |
| A17 | Orçamento de performance + ferramentas sem dependência nova: `docs/perf-budget.md` (LCP ≤ 2.0 s mobile, CLS < 0.05, JS inicial ≤ 250 kB gz na home e ≤ 350 kB no shop, ≤ 6 preloads de fonte), script `scripts/lighthouse.sh` que roda `npx lighthouse` (mobile+desktop) contra `npm run build && npm start` para `/en`, `/en/solutions`, `/en/shop`, `/en/shop/c/<slug>`, uma PDP; registra JSON em `scratchpad`/PR. | Claude Perf (passa de "provisional" a medido) | S | Baixo | `docs/perf-budget.md`, `scripts/lighthouse.sh`, `package.json` (script) | builder-site | yes | Script roda e gera relatório; valores antes/depois anexados ao PR |
| A18 | e2e: `e2e/site-seo.spec.ts` (canonical/hreflang/JSON-LD por rota), `e2e/a11y-smoke.spec.ts` (h1 único, skip link, sem console 401 no shop, networkidle do shop), estender `e2e/shop-seo.spec.ts` (ItemList, títulos). | — (garante regressão) | S | Baixo | `e2e/**` | reviewer define, builder-site/shop implementam nas suas tasks | no (fim) | `npm run test:e2e` verde |

**Resumo A por agente**: builder-site A1–A4(a,c,d), A9, A11, A12, A13(ui/privacy), A14, A17 · builder-shop A5–A8, A10, A13(shop), A16 · builder-admin A4(b), A15 · security-reviewer A7 · i18n ao final · reviewer ao final.

---

## Bloco B — conteúdo/dados que o Patrick corrige no admin (sem código)

| # | O que corrigir | Onde (admin) · registro · campo | Move | Como verificar |
|---|----------------|--------------------------------|------|----------------|
| B1 | Slug do case study "Elite Blu" | Admin → Case Studies → registro **Elite Blu** → campo **Slug** = `elite-blu` → Salvar/publicar | Gemini Content QA High; Claude gap nº 1; ChatGPT "broken link" | `curl -I $H/en/case-studies/elite-blu` → 200; card em `/en/case-studies` aponta para ele |
| B2 | Post do blog com slug `why-we-decided-to-make-our-own-bucket` exibe "Market Notes \| August 2026" | Admin → Blog → post com esse slug → **ou** restaurar o artigo do balde (título/corpo) **ou** mudar **Slug** para `market-notes-august-2026` (e, se quiser, recriar o post do balde) | Gemini Content QA High; Claude gap nº 2; ChatGPT "content mismatch" | `curl $H/en/blog/<slug>` → `<h1>` coerente com o slug |
| B3 | Produto `CN-WS-001` "Cloud management platform" em Growing | Admin → Products → **CN-WS-001** → **Category/Subcategory** → mover para a categoria correta (ex.: "Machinery & Automation" / criar subcategoria "Software" em Admin → Marketplace → Filters/Categories, se não existir) | ChatGPT Product presentation 6.5→7; Gemini "Catalog" Medium; Claude gap nº 9 | PDP mostra breadcrumb correto; `/en/shop/c/growing` não lista o SKU |
| B4 | Descrições finas e specs ausentes nos produtos mais visíveis | Admin → Products → para cada SKU dos **24 primeiros** de cada categoria principal (prioridade: Growing › Pots, Packaging): **Description** (≥ 60 palavras: uso, material, benefício), **Specifications** (dimensões, material, volume/capacidade, cor, pack), **Logistics** (unidades/caixa, caixas/palete, dimensões e peso — campos D8 já existentes), **Downloads** (ficha técnica PDF) | ChatGPT Product presentation →8; Gemini "Catalog" Medium; Claude Trust/B2B | PDP mostra tabela de specs ≥ 5 linhas e logística; amostra de 10 PDPs auditada |
| B5 | Meta descriptions institucionais (override opcional ao fallback de A4) | Admin → Pages → **Contact** → SEO → **Meta description**; **About** → Meta → **Description**; **Blog page** e **Case Studies page** → **Meta description**; cada **Case Study** → SEO → Description/**Excerpt** | ChatGPT SEO; Gemini Metadata | `<meta name="description">` com o texto definido |
| B6 | Deep links Soluções → categorias do shop | Admin → Solutions (cada etapa/vertical) → **CTA href** = `/shop/c/<categoria>` ou `/shop/c/<categoria>/<sub>` (URLs já existem desde a fase anterior) em vez de `/shop` | Gemini "Shop Discoverability"; ChatGPT Navigation (parcial) | `/en/solutions` contém ≥ 3 links `/shop/c/` |
| B7 | Fotografia genérica: capas/galerias de case studies ainda apontam para `images.unsplash.com` (seed); hero da home "machinery footage" | Admin → Case Studies → **Cover image / Gallery** (fotos reais do cliente/projeto); Admin → Homepage → **Hero** → vídeo real da Oboya (≤ 3 MB, H.264) e **imagem poster** | ChatGPT Visual 7→7.5, Homepage 7→7.5; Claude Trust | HTML do site sem `images.unsplash.com`; poster do hero é foto Oboya |
| B8 | Case studies com **Excerpt** e **Metric** preenchidos (alimentam meta description, cards e `Article`) | Admin → Case Studies → cada registro → **Excerpt**, **Metric**, **Client**, **Timeline** | ChatGPT International credibility; Claude Trust | Listagem mostra métrica em todos os cards |
| B9 | Produtos "sob consulta" com preço público onde a política permitir (habilita `Offer` no JSON-LD e, se D3 aprovado, "from" price) | Admin → Products → **Sale mode** ≠ quote + **Price list** (USD ao menos) nos SKUs padronizados (potes, bandejas, embalagens) | Gemini Shop pricing High; ChatGPT shop | PDP desses SKUs tem `offers` no JSON-LD |
| B10 | Confirmar toggles de confiança ligados: certificações (BRCGS, Sedex, GRS, ISO) na home/about, mapa de localizações, "Admin Login" desligado no footer (D4 anterior) | Admin → Homepage → seções; Admin → Footer → **Admin Login** = off | ChatGPT Trust/International; Gemini footer | HTML da home contém a seção de certificações; footer sem "Admin Login" |

---

## Bloco C — decisões do Patrick (layout/copy institucional, política de preço, admin)

| # | Decisão | Opções | Recomendação | Impacto esperado | Esf | Agente / arquivos | Risco |
|---|---------|--------|--------------|------------------|-----|-------------------|-------|
| D1 | **Navegação inline no desktop** | (i) manter hambúrguer; (ii) links principais (Solutions, About, Case Studies, Blog, FAQs) inline em `≥lg` **só na barra sólida** (páginas internas e home após rolar), hero transparente da home continua minimal; (iii) inline também sobre o hero | **(ii)** — preserva a hero da home, resolve a crítica dos três avaliadores | ChatGPT Navigation 6.5→8, Gemini UX Low-Med, Claude A11y/UX +0.3 → **+0.3 a +0.4 na nota geral do site** | M | builder-site: `src/components/layouts/Navbar.tsx`, `navbar/MobileNav.tsx`; e2e screenshot | Médio (layout institucional); sem copy nova (labels do CMS `mainNavigation`) |
| D2 | **Cookie banner compacto** | (i) manter; (ii) card compacto (max-w-md, canto inferior-esquerdo no desktop; 1 linha + 2 botões no mobile, ~8% da viewport) | **(ii)** | Gemini "cookie banner is large"; Claude A11y "20% da viewport" → +0.1–0.2 | S | builder-site: `src/components/privacy/CookieConsentBanner.tsx` | Baixo (manter mesmas opções aceitar/recusar — LGPD/GDPR intactos) |
| D3 | **Preço indicativo sem escolher país** | (i) manter "Local price only"; (ii) "From US$ X" = menor preço público entre listas (só produtos não-quote) com disclaimer "indicative, confirmed by local sales"; (iii) faixas (€/€€/€€€); (iv) preço só logado | **(ii)** nos SKUs com preço público + manter "quote" para o resto; também preenche `AggregateOffer.lowPrice` | ChatGPT shop 6.5→7.3 (maior alavanca), Gemini Shop pricing High, Claude B2B 7→8 → **+0.5 no shop** | M | builder-shop: `ProductCard.tsx`, `ProductDetailView.tsx`, `src/lib/shop/pricing` (helper + teste), `product-jsonld.ts`; `messages/en/shop.json` | Política comercial: preço USD exposto a concorrentes; mitigado por disclaimer e só para SKUs que o Patrick marcar (B9) |
| D4 | **Prazo de entrega (lead time) estruturado** | (i) só copy (A16); (ii) campo novo `leadTime` no produto (admin + migração Supabase + PDP/card "Typical lead time: 4–6 weeks"); (iii) valor padrão por categoria no config do shop (admin) | **(ii)**, com fallback (iii) | ChatGPT shop "no lead time", Gemini "Shared in the quote", Claude B2B → **+0.2–0.3 no shop** | M | builder-admin (form de produto, bulk, `src/lib/cms/repositories/product-repository.ts`, `supabase/migrations/2026MMDD_product_lead_time.sql`) → builder-shop (PDP/card) → security-reviewer (migração/RLS) | Médio (migração; RLS inalterada) |
| D5 | **Breadcrumbs visíveis** nas páginas institucionais (blog, news, case studies, solutions, about, faqs, work) | (i) só JSON-LD (A3); (ii) faixa discreta abaixo da navbar (texto 12–13 px, tokens `oboya-blue-dark/70`) | **(ii)** | ChatGPT Navigation +0.3, Claude A11y/SEO +0.2 | S | builder-site: `src/components/layout/Breadcrumbs.tsx` (novo) + inclusão nas páginas | Baixo-médio (layout) |
| D6 | **Meta descriptions**: automático (A4) vs escritas pelo Patrick (B5) | (i) só automático; (ii) automático + override no admin | **(ii)** (já é assim para a maioria; só confirmar que não quer revisar textos) | — | — | — | — |
| D7 | **SLA de resposta** a cotação exibido no shop/checkout | "1 business day" / "24 business hours" / não prometer | **"within 1 business day"** (já existe benefício "24 hours" na PDP) | Gemini "Post-submission clarity"; ChatGPT Lead gen 7→7.5 | S | A16 depende | Compromisso comercial |
| D8 | **Headline/subtítulo da home e hero** | (i) manter; (ii) aplicar sugestão "Growing Solutions. Global Supply. One Partner." (editável no admin, sem código) | Decisão de marca; tecnicamente **sem código** | ChatGPT Homepage 7→8 se aplicado; Gemini neutro | — | Patrick no admin (Homepage → Hero) | Copy institucional |
| D9 | **Busca no site institucional** | (i) não; (ii) `WebSite.SearchAction` apontando para a busca do shop (A2); (iii) busca global (shop + blog + cases) | **(ii)** agora; (iii) backlog | Marginal (+0.1) | — | — | — |
| D10 | **Produtos relacionados em case studies** (campo novo no admin + bloco na página) | (i) não; (ii) sim | **Backlog** — ganho pequeno vs esforço | ChatGPT Lead gen +0.2 | M | builder-admin + builder-site | Admin |
| D11 | **Forma de eliminar o 401 anônimo** | (a) cookie-dica não-httpOnly setado/limpo no login/logout, cliente não chama a API sem ele; (b) `/api/account/me` → 200 `{signedIn:false}` | **(b)** (mais simples, sem estado duplicado) | ver A7 | S | ver A7 | security-reviewer |
| D12 | **AVIF** em `next.config.ts` | (i) só WebP; (ii) `["image/avif","image/webp"]` | **(i)** — custo de transformação Vercel; WebP já satisfaz Lighthouse | 0 | — | — | Custo |
| D13 | **Contraste em componentes institucionais** (texto verde/azul-claro sobre branco em seções da home/about) | (i) deixar; (ii) ajustar para `oboya-blue`/`oboya-blue-dark` ou fundo colorido onde falha AA (lista sai do axe em A13) | **(ii)** restrito aos casos < 4.5:1 | Claude A11y →8.5 em todas as páginas | S | builder-site (lista produzida por A13) | Baixo (tokens da paleta) |

---

## Fases, ordem e paralelismo

**Fase 0 — Patrick (admin), em paralelo com tudo**: B1, B2, B3, B6, B10 (minutos cada) → depois B4, B5, B7, B8, B9 (horas). Nenhum código.

**Fase 1 — A: SEO técnico e higiene** (3 builders em paralelo; arquivos disjuntos)
- builder-site: A1 → A2 → A3 (sequenciais, `src/lib/seo/*` compartilhado) ; A4(a,c,d), A9, A14 paralelos entre si.
- builder-shop: A5, A6, A10 paralelos; A7 (depois security-reviewer); A8.
- builder-admin: A4(b), A15.
- Depois: i18n (shop.json, common.json) → reviewer → security-reviewer (A7).

**Fase 2 — A: performance e acessibilidade** (pode começar junto com a Fase 1; arquivos distintos)
- builder-site: A11, A12, A17, A13(ui/privacy). builder-shop: A13(shop) → A16 (mesmo `ProductDetailView.tsx`). A18 ao final (ambos).
- Medição: `scripts/lighthouse.sh` antes (na `main`) e depois; anexar ao PR.

**Fase 3 — C aprovados** (após decisões; começa quando Fase 1 estiver em review)
- builder-site: D1 (Navbar), D2 (cookie), D5 (breadcrumbs), D13. D1 e D2 não compartilham arquivos → paralelo; D5 toca as mesmas páginas de A3 → só depois da Fase 1.
- builder-shop: D3 (preço indicativo) — toca `ProductCard.tsx`/`ProductDetailView.tsx` → após A13/A16.
- builder-admin → builder-shop → security-reviewer: D4 (lead time: form admin + migração → PDP/card).
- i18n → reviewer → security-reviewer (D4).

**Fechamento**: `npm run lint && npm run i18n:check && npm test && npm run build && npm run test:e2e`; Lighthouse prod mobile/desktop nas 5 rotas (meta ≥ 90 Perf, ≥ 95 A11y/SEO/Best Practices); Rich Results Test em home, blog post, case study, categoria, PDP, FAQs; `curl` das rotas listadas em A1; re-executar a avaliação independente (mesmo roteiro do relatório) e registrar as notas no plano.

## Arquivos compartilhados (regra 7) — um agente por vez
`messages/en/shop.json` (builder-shop na Fase 1; D3/D4 depois) · `messages/en/common.json` (builder-site) · `messages/en/admin.json` (builder-admin, só D4) · `src/components/ui/not-found-page.tsx` (builder-site) · `src/lib/seo/*` novo (builder-site; builder-shop **não** edita — reutiliza `serializeJsonLd` de `src/lib/shop/product-jsonld.ts` até A2 mover o util; depois importa de `src/lib/seo/jsonld.ts` numa task separada) · `ProductDetailView.tsx`/`ProductCard.tsx` (A13 → A16 → D3 sequenciais) · `src/app/sitemap.ts` (builder-shop).

## i18n
Novas/alteradas em `messages/en/` (`namespace.path`):
- Fase 1/2 (A): `shop.metaTitle` (alterada), `shop.metaDescription` (nova), `shop.seo.categoryTitle` (alterada, `{category}`), `shop.seo.categoryDescription` (alterada, `{category}`, `{count, plural, one {# product} other {# products}}`), `shop.pdp.priceConfirmedInQuote` (nova), `shop.pdp.leadTimeConfirmedInQuote` (nova; substitui os dois usos de `shop.pdp.sharedInQuote`, que pode ser removida), `common.skipToContent` (nova), `common.breadcrumbHome` (nova), `common.notFoundMetaTitle` (nova), `footer.landmarkLabel` (nova, se o footer não tiver rótulo).
- Fase 3 (C, só se aprovados): D3 `shop.card.fromPrice` (`{price}`), `shop.pdp.indicativeFrom` (`{price}`), `shop.pdp.indicativeDisclaimer`; D4 `shop.pdp.leadTimeRowValue` (`{value}`), `shop.card.leadTime` (`{value}`), `admin.products.leadTime.label`, `admin.products.leadTime.help`, `admin.products.leadTime.placeholder`; D5 nenhuma (usa `common.breadcrumbHome` + títulos existentes); D1/D2 nenhuma.
- Builders editam só `messages/en/*`; `i18n` espelha pt-BR/es/zh-CN ao fim de cada fase; placeholders ICU idênticos.

## Acceptance criteria (globais)
- [ ] Toda rota indexável (institucional + shop) responde com 1 canonical absoluto sem query, 4 `hreflang` + `x-default` (`e2e/site-seo.spec.ts` + `curl`).
- [ ] Home contém `Organization` + `WebSite`; posts e case studies contêm `Article` + `BreadcrumbList`; `/faqs` contém `FAQPage`; listagens contêm `ItemList`; Rich Results Test sem erros em 6 URLs de amostra.
- [ ] Nenhuma `<meta name="description">` igual ao `<title>`; todas entre 50 e 160 chars; `<title>` do shop e das categorias descritivos.
- [ ] `/en/zzz` → 404 com `<h1>`, `noindex`, CLS < 0.05; nenhuma imagem remota de placeholder.
- [ ] Shop deslogado: 0 erros 401 no console; `/en/shop` atinge `networkidle` < 10 s em produção.
- [ ] Lighthouse (build de produção, `scripts/lighthouse.sh`): Performance ≥ 90 mobile em `/en`, `/en/solutions`, `/en/shop`, categoria e PDP; A11y, SEO e Best Practices ≥ 95; ≤ 6 preloads de fonte; LCP mobile da home ≤ 2.0 s.
- [ ] axe sem `color-contrast` nas rotas do shop (e, se D13, em toda rota pública).
- [ ] Sitemap: toda entrada com alternates; sem `lastmod` artificial.
- [ ] Bloco B conferido: `/en/case-studies/elite-blu` 200; slug do blog coerente; `CN-WS-001` fora de Growing; ≥ 10 PDPs com ≥ 5 specs; HTML sem `images.unsplash.com`.
- [ ] Nenhum texto/layout institucional alterado fora dos itens C aprovados; nenhum arquivo de `src/app/admin/**`/`src/components/admin/**` alterado fora de D4 (se aprovado).
- [ ] lint + i18n:check + test + build + test:e2e passam; notas re-avaliadas registradas no plano (meta > 8 em todas as células da tabela).

## Risks / notes
- **Auth/API (A7)**: muda a resposta de `/api/account/me` para anônimos — revisar que o corpo 200 só contém `signedIn:false` + `authFlags` públicas; `Cache-Control: no-store` já aplicado por `next.config.ts`. Dispara `security-reviewer`. Nenhuma mudança em RLS, Supabase, cron ou segredos.
- **D4 (lead time)**: nova coluna/JSON no produto via `supabase/migrations/YYYYMMDD_product_lead_time.sql`; RLS permanece; bulk import/edição deve validar formato; `security-reviewer` obrigatório.
- **D3 (preço indicativo)**: expõe preço USD público; só para SKUs com `saleMode ≠ quote` e preço > 0 (`toPublicProduct` já zera os demais) — nunca mostrar preço de "quote". Disclaimer obrigatório. Política comercial é do Patrick.
- **Fontes (A11)**: confirmar licença de uso web da Neue Haas/Plus Jakarta Display para conversão WOFF2 (o uso self-hosted já existe; só muda o container). Qualquer peso removido que esteja em uso quebra o visual → auditar classes antes.
- **Hero (A12)**: a `HomeIntroGate` passa a liberar no poster, não no `play()`; variação visual mínima (fade do vídeo após a intro). Se indesejado, aplicar só `poster`/`preload`.
- **A4(b)** altera default do CMS de contato (área admin): o override gravado no banco, se existir, prevalece — nenhum dado é perdido.
- **Sem dependências novas**: Lighthouse e axe via `npx` em scripts, não em `package.json` `dependencies`. Se o reviewer quiser axe nos e2e (`@axe-core/playwright`), justificar no relatório.
- **Dados não confiáveis**: os textos ChatGPT/Gemini foram usados só como hipóteses; todos os gaps acima foram confirmados no repositório em 2026-12-14. Mudanças de B dependem do estado atual do Supabase (não visível no repo).
- **Expectativa**: avaliadores LLM variam ±0.3 entre execuções; a meta operacional é terminar com ≥ 8.3 projetado para ter margem.

## Perguntas para o Patrick (responder sim/não ou opção)
1. D1 — Mostrar links principais inline no desktop na barra sólida (páginas internas e home após rolar)? (rec.: sim)
2. D2 — Cookie banner compacto (card pequeno, mesmas opções)? (rec.: sim)
3. D3 — Exibir "From US$ X" indicativo nos SKUs com preço público, com disclaimer? (rec.: sim) Quais categorias podem ter preço público (B9)?
4. D4 — Criar campo "lead time" no produto (admin + migração) e exibir na PDP/card? (rec.: sim) Alternativa: só copy "confirmed in your quotation".
5. D5 — Breadcrumbs visíveis nas páginas institucionais? (rec.: sim)
6. D7 — Qual SLA de resposta à cotação podemos prometer: "1 business day"? (rec.: sim)
7. D8 — Trocar headline/subtítulo da home e o vídeo do hero (você faz no admin)? (opcional)
8. D11 — Eliminar o 401 com resposta 200 `{signedIn:false}` em `/api/account/me`? (rec.: sim)
9. D13 — Ajustar cores que falham contraste AA também em seções institucionais, usando só tokens da paleta? (rec.: sim)
10. D6/D9/D10/D12 — aceitar recomendações (descrição automática + override; SearchAction apontando p/ busca do shop; produtos relacionados em cases no backlog; sem AVIF)? (rec.: sim)
11. Bloco B — você faz B1, B2, B3, B6, B10 agora (minutos) e B4, B5, B7, B8, B9 ao longo da semana? Precisa de lista de SKUs prioritários exportada do catálogo?

## Decisões do Patrick (2026-12-14)
| Pergunta | Decisão |
|---|---|
| D1 Menu inline no desktop | **Sim** (páginas internas; home após rolar) |
| D2 Cookie banner compacto | **Sim** |
| D3 Preço indicativo "A partir de US$ X" | **Sim, só onde há preço público** (todas as categorias com preço público; itens sob consulta seguem sem preço) |
| D4 Lead time | **Só frase genérica** ("prazo e preço confirmados na sua cotação"); sem campo novo |
| D5 Breadcrumbs visíveis no institucional | **Sim** |
| D7 SLA de resposta | **1 dia útil** ("replies within 1 business day") |
| D13 Contraste AA também no institucional | **Sim**, só tons da paleta |
| D11 401 → 200 `{signedIn:false}` | **Sim** (security-reviewer) |
| D8 Headline/vídeo da home | **Não por agora** |
| D6/D9/D10/D12 | **Aceitas** as recomendações |
| Bloco B | Patrick faz os rápidos agora e o resto na semana; **exportar planilha de SKUs prioritários** com o que falta em cada um |
