# Feedback externo dez/2026 (ChatGPT + Gemini) — plano de execução

- status: implemented (review fix loop 1 applied 2026-12-14; pending final review)
- requested: 2026-12-14 · by: Patrick (via orquestrador)

## Goal
Transformar as duas avaliações externas de www.oboya-horticulture.com (ChatGPT e Gemini, arquivos de texto não confiáveis, tratados só como entrada) em trabalho verificado no código. Cada afirmação foi checada contra o repositório e classificada; só entram nas fases de execução os itens que respeitam as restrições do dono: **nada de texto/layout institucional, nada de admin, nada de dados do CMS**. Escopo permitido: visual/estrutura do webshop (/shop, PDP, listagem, checkout, área da conta) e implementações técnicas (SEO, SSR, metadata, sitemap, JSON-LD, performance, a11y, bugs técnicos).

Legenda de veredito: **(a)** já existe / feedback desatualizado · **(b)** gap real, no escopo · **(c)** gap real, fora do escopo → decisão do Patrick · **(d)** falso / não verificável.

## Contexto técnico verificado (base para os vereditos)
- `/shop` é uma casca estática: `src/app/[locale]/shop/layout.tsx:1-5` documenta que o catálogo carrega no cliente via `/api/shop/catalog`; `ShopPageContent.tsx:43-51` devolve apenas `<CatalogLoading/>` enquanto `catalogReady` é falso. **O HTML servido de /shop não contém nenhum produto, categoria ou H1 real** (só "Loading catalog…").
- Categorias são só query string (`/shop?category=<slug>`, `url-state.ts:144`, `CategoryGrid.tsx:51`); não há rota indexável por categoria.
- PDP `src/app/[locale]/shop/products/[id]/page.tsx` renderiza server-side nome/descrição/specs (bom), mas `generateMetadata` (l.22-40) só devolve `title`+`description`: sem `alternates.canonical`/`languages`, sem `openGraph`, sem JSON-LD (`Product`/`Offer`/`BreadcrumbList`). Único JSON-LD do site é `JobPosting` (`src/components/work-with-us/JobPostingJsonLd.tsx`).
- `src/app/sitemap.ts`: inclui `/shop` e `/shop/products/<sku>` (só publicados, l.69-77), mas não inclui categorias; `lastModified` de produto é sempre `new Date()`.
- `public/robots.txt` OK (Allow /, Disallow /admin, /api; aponta sitemap).
- Card (`ProductCard.tsx:213`) já mostra MOQ; não mostra `stockStatus` nem disponibilidade regional (grep `stockStatus` em `src/components/shop` = 0 ocorrências). Modelo `ShopProduct` (`src/lib/shop/types.ts`) **não tem** campos pack/pallet; existe só `specs[]` livre.
- Checkout (`RfqDetailsForm.tsx`) tem company/contact/email/phone/country/notes; **não há** porto/país de entrega, data desejada nem expectativa de resposta (grep `port|deliveryDate|respond|hours` em `messages/en/checkout.json` = 0). A API `/api/shop/rfq/route.ts` não aceita esses campos; o payload é persistido em JSONB (`addQuoteSubmissionWithReference`, `forms.server.ts:349`; `customer_create_order.submission_data`).
- Footer: link "Admin Login" é controlado por CMS (`footer-repository.ts:116` default `enabled: true`; render em `Footer.tsx:132-141`).
- Home usa `Navbar variant="minimal"` (`src/app/[locale]/page.tsx:60`), páginas internas usam a nav completa — diferença intencional de layout institucional.
- `BusinessSolutions.tsx:98,166-237` renderiza um trilho virtual de 7 slots para N cards (REACH=3), repetindo cards no DOM (com `aria-hidden` nos externos). Isso explica a "duplicação" vista pelo Gemini.
- "Lorem ipsum": `src/lib/lorem.ts`, `src/components/sections/LoremContent.tsx` e `PageListing.tsx` (usa `common.loremShort`) existem, mas **nenhum é importado** (grep = 0 usos). `/products` e `/industries` **404** (`src/constants/pages.ts:8`). Código morto, não página pública.
- Já entregues: contas de cliente (`src/app/[locale]/account/**`), pedidos/tracking (`account/(portal)/orders/[id]`), reorder (`ReorderButton.tsx`, `/api/account/orders/[id]/reorder`), comparar, favoritos, vistos recentemente, cotação multi-SKU, busca por nome/SKU (`ShopSearch.tsx:50-68`), filtros por aplicação/cultura/certificação/origem/custom, preço/moeda por país, downloads e specs na PDP, produtos relacionados.

## Resumo executivo
1. Os dois avaliadores olharam o site "de fora" e, por isso, **não viram o shop**: o HTML de `/shop` não tem produtos e as categorias não têm URL própria. Esse é o gap técnico nº 1 e está 100% no escopo.
2. A maior parte das "funções essenciais" sugeridas pelo ChatGPT **já existe** (contas, cotação, reorder, busca por SKU, comparar, multi-moeda/idioma). O que falta de fato: quick-order por SKU, pedido de amostra, sinal de estoque/disponibilidade regional no card, campos de entrega no checkout, SEO da PDP (canonical, hreflang, OG, JSON-LD), sitemap de categorias.
3. "Lorem ipsum" é **falso/desatualizado** (código morto + rota 404). Entretanto há lixo a remover (`lorem.ts`, `LoremContent`, `PageListing`, chaves `common.lorem*`) para nunca mais vazar.
4. Itens institucionais (headline da home, nav da home, duplicidade visual do carrossel, remover "Admin Login", entidade legal/falência 2021, preço por cliente, ERP) ficam em **"Decisões do Patrick"**.
5. Proposta em 4 fases; fases 1-3 são técnicas/shop e não tocam texto institucional; a fase 4 depende de decisão.

## Feedback ChatGPT
| # | Item | Veredito | Evidência | Ajuste proposto |
|---|------|----------|-----------|-----------------|
| C1 | Home precisa de headline comercial mais forte ("Growing Solutions. Global Supply. One Partner.") | (c) | Texto da hero vem do CMS (`readHomepageSettings`, `page.tsx:39-55`) | Nenhum; copy institucional. Decisão do Patrick (pode editar no admin). |
| C2 | "Indexed Products page contains Lorem ipsum" | (d) | `pages.ts:8` — `/products` 404; `LoremContent`/`PageListing`/`lib/lorem.ts` sem importadores | Remover código morto + chaves `common.loremShort/loremLink`, `pages.*.lorem*` se existirem; adicionar teste/guard de build que falha se "lorem ipsum" aparecer em `messages/en` ou `src` fora de testes (T1.6). |
| C3 | Cada categoria deve ter fotos, specs, dimensões, variações, aplicações, docs, relacionados, compra/enquiry | (a) parcial / (b) | PDP já tem galeria, specs, downloads, relacionados, cores, RFQ (`ProductDetailView.tsx`). **Falta** página de categoria indexável | T1.2 rotas `/shop/c/[category]` e `/shop/c/[category]/[subcategory]` com SSR. Conteúdo dos produtos é dado do CMS (fora). |
| C4 | Navegação orientada a 5 necessidades do cliente | (c) | Nav vem de `getMainNavigation` + CMS header | Institucional. Sem ação. |
| C5 | Trust: manufatura, QA, certificações, locais, referências | (a)/(c) | Gemini confirma certificações, cases, testemunhos já presentes | Sem ação técnica. |
| C6 | "Não verifiquei shop transacional com catálogo, carrinho e checkout" | (a) + (b) técnico | Shop existe (RFQ-first); invisível a crawlers por `ShopPageContent.tsx:43-51` | T1.1 SSR do catálogo (ver Revisão técnica R1). |
| C7 | Buscar por nome e SKU | (a) | `ShopSearch.tsx:50-68` | — |
| C8 | Filtrar por dimensão/material/aplicação | (a) parcial | Filtros por aplicação/cultura/certificação/origem/custom (`url-state.ts`); dimensão/material só se cadastrados como grupo custom no admin (dado CMS) | Sem ação técnica; decisão de cadastro. |
| C9 | Ver especificações técnicas | (a) | `SpecificationTable`, `keySpecs` na PDP | — |
| C10 | Download de catálogos | (a) parcial / (b) | Downloads por produto (`DownloadsList`). Não há catálogo geral | T3.3 botão "Baixar lista de produtos (PDF/CSV)" gerado a partir do catálogo público — sem dado novo. Opcional; ver decisão D7. |
| C11 | Request samples | (b) | Nenhuma ocorrência de `sample` em `src/components/shop` | T3.1 checkbox "Solicitar amostra" por linha na cotação (campo novo no payload RFQ, salvo em JSONB; ver Riscos). |
| C12 | Adicionar produtos a cotações | (a) | QuoteCart / checkout | — |
| C13 | Repetir pedidos anteriores | (a) | `ReorderButton.tsx`, `/api/account/orders/[id]/reorder` | — |
| C14 | Preço específico por cliente | (c) | Preços por país/moeda (`price-lists`), não por cliente | Regra de negócio + admin + ERP. Decisão D5. |
| C15 | Registro de cliente | (a) | `src/app/[locale]/account/**` | — |
| C16 | Bulk ordering | (a) parcial / (b) | Quantidade por linha + MOQ; não há entrada em massa | T3.2 Quick order por SKU (textarea "SKU, qtd" por linha) na página de cotação/carrinho. |
| C17 | Quick order by SKU | (b) | idem | T3.2. |
| C18 | Stock & delivery info | (b) parcial | `stockStatus`/`availability` existem no modelo, não aparecem no card/PDP | T2.1 badge de disponibilidade no card e PDP (usa dados já cadastrados). |
| C19 | Multi-moeda e idioma | (a) | `CurrencySelector`, 4 locales | — |
| C20 | Pagamento online | (c) | RFQ-first é decisão do negócio (Gemini concorda) | Sem ação. |
| C21 | Integração ERP/CRM | (a) parcial / (c) | `scheduleCrmForward` já existe (`rfq/route.ts:429`); ERP não | Decisão D6. |
| C22 | Rastreio de pedidos | (a) | `account/(portal)/orders/[id]` | — |
| C23 | Disponibilidade regional | (b) | `enabledCountries`/`availability` existem; não exibidos | T2.1 / T2.2. |
| C24 | Entidade legal / falência da Oboya Horticulture Industries AB (2021) | (c) | Jurídico/institucional; rodapé e Terms vêm do CMS | Decisão D1 (texto de "operado por" no footer/Terms via admin). Sem código. |
| C25 | Melhorar fotografia / consistência visual | (c) | Mídia = dado CMS | Sem ação. |
| C26 | "SEO: weak indexed product content" | (b) | Confirmado por R1-R6 | Fase 1 inteira. |

## Feedback Gemini
| # | Item | Veredito | Evidência | Ajuste proposto |
|---|------|----------|-----------|-----------------|
| G1 | Cards de soluções duplicados na home (Fruits, Logistics & Display) | (c) com opção técnica | `BusinessSolutions.tsx:98` — 7 slots para 5 itens; cards repetidos no DOM com `aria-hidden` | Visualmente não duplica para humanos; duplica para crawler/leitor de tela/LLM. Correção técnica possível sem mudar layout: renderizar só os slots visíveis (`|s| <= VISIBLE`) ou marcar clones com `inert`+`data-clone` e excluir do texto. **Toca layout institucional → decisão D2.** |
| G2 | Nav da home simplificada vs. interna completa | (c) | `page.tsx:60` `variant="minimal"` intencional | Decisão D3. |
| G3 | `/shop` e `/solutions` não indexam bem (CSR / links não rastreáveis) | (b) para /shop; (a)/(verificar) para /solutions | `/shop`: confirmado (R1). `/solutions`: `solutions/page.tsx` tem metadata + OG; `SolutionsPageContent` em Suspense — verificar se o conteúdo é SSR (T1.7 curl) | T1.1, T1.2, T1.3; T1.7 verificação de `/solutions` sem mudar layout. |
| G4 | "Admin Login" no footer público | (c) | `footer-repository.ts:116` default `enabled:true`; desligável no admin | Decisão D4: desligar no admin (dado CMS, sem código) **ou** mudar o default no código para `false` (mantém override do CMS). Recomendado: via admin. |
| G5 | Shop é RFQ-first, não transacional | (a) | Confirmado; alinhado ao B2B | — |
| G6 | Falta MOQ, pack/pallet, disponibilidade regional antes do carrinho | (a) MOQ / (b) estoque e região / (c) pack-pallet | MOQ já no card (`ProductCard.tsx:213`). `stockStatus` não exibido. Pack/pallet não existe no modelo | T2.1 badge estoque; T2.2 pill "Disponível no seu país/Não disponível em X" quando país selecionado; T2.3 exibir até 2 specs-chave no card **se** o rótulo casar com lista de heurísticas (`pack|pallet|units per|pcs`) — sem campo novo. Campo estruturado pack/pallet exige admin → D8. |
| G7 | Sem deep-links de categoria a partir da home institucional | (b) parcial | Deep-links existem na home do shop (`CategoryGrid`), não na home do site (institucional) | Ao criar URLs `/shop/c/<slug>` (T1.2) elas ficam disponíveis para o Patrick usar nos CTAs do CMS. Sem alteração na home. |
| G8 | Checkout: expectativa de resposta, país/porto de entrega, data desejada | (b) | `RfqDetailsForm.tsx` sem esses campos; `checkout.json` sem copy | T3.4 campos opcionais `deliveryCountry`, `deliveryPort`, `desiredDeliveryDate`, `incotermPreference` + linha "Um especialista regional responde em até 1 dia útil" (já existe copy semelhante em `shop.pdp.defaultBenefits`: "Quote answered within 24 hours"). |
| G9 | SSR metadata + sitemaps para categorias do shop | (b) | `sitemap.ts` sem categorias | T1.2 + T1.4. |

## Revisão técnica própria (gaps adicionais)
| # | Gap | Evidência | Proposta |
|---|-----|-----------|----------|
| R1 | HTML de `/shop` sem produtos (CSR total) | `ShopPageContent.tsx:43-51`, `shop/layout.tsx:1-5` | Server component pai lê `readProducts` + taxonomia (mesmo que `/api/shop/catalog`) e passa `initialCatalog` ao `ShopProvider`/`ShopPageContent`; render da home do shop e da grade com dados iniciais já no HTML. Manter cache por tag (já usado pela rota API). Aceite: `curl /en/shop` contém nomes de ≥1 categoria e ≥8 produtos. |
| R2 | Sem URLs indexáveis por categoria/subcategoria | `url-state.ts:144`, `CategoryGrid.tsx:51` | Rotas `/[locale]/shop/c/[category]` e `/shop/c/[category]/[sub]` (slug de `ShopCategory.slug`, fallback id) que pré-aplicam o filtro, SSR da listagem, H1 = nome da categoria, `generateMetadata` (title/description/canonical/hreflang), `BreadcrumbList` JSON-LD. Links internos (CategoryGrid, DepartmentStrip, breadcrumb PDP, FilterChips) passam a apontar para `/shop/c/...`; `?category=` continua aceito (redirect 308 para a rota canônica). |
| R3 | PDP sem canonical/hreflang/OG/JSON-LD | `products/[id]/page.tsx:22-40` | `alternates.canonical` + `languages`; `openGraph` (title, description, images[0], type `website`); `<script type="application/ld+json">` `Product` (name, sku, image[], description, brand Oboya, category) + `Offer` apenas quando `saleMode !== "quote"` e há preço na moeda padrão do país-padrão (senão omitir Offer ou usar `availability` só) + `BreadcrumbList`. Escape `<` → `<` (padrão da doc Next `json-ld.md`). |
| R4 | Canonical com query params (`?variant=`, `?country=`, `?currency=`, `?all=1`) | `ProductCard.tsx:80-82`, `url-state.ts` | Canonical sempre sem query na PDP e em `/shop`; `robots: { index: false }` em `/shop/favorites`, `/shop/compare`, `/checkout`, `/account/**` (estado do usuário). |
| R5 | Sitemap sem categorias; `/shop/cart` e `/shop/checkout` só redirecionam | `sitemap.ts`, `shop/cart/page.tsx`, `shop/checkout/page.tsx` | Adicionar entradas `/shop/c/<slug>` por locale; manter produtos; usar `hreflang` via `alternates.languages` no sitemap (suportado por `MetadataRoute.Sitemap`). |
| R6 | Sem `og:image` padrão no site e sem `opengraph-image` | grep `openGraph` só em 5 páginas | Definir `openGraph.images` default em `src/app/[locale]/layout.tsx` (logo/brand asset já em `public/`) — técnico, sem copy. |
| R7 | LCP do shop: hero carousel + espera de `/api/shop/catalog` | `HeroCarousel.tsx`, `CatalogLoading` | Com R1 o first paint já traz conteúdo; marcar primeira imagem do hero `priority`; medir com Lighthouse antes/depois. |
| R8 | Empty state SEO: texto "Loading catalog…" é o único H-level em /shop | `ShopStateViews.tsx:52-69` | Resolvido por R1; garantir `<h1>` SSR na home do shop. |
| R9 | A11y: cards repetidos com `aria-hidden` ainda recebem foco? (`tabIndex=-1` já tratado) | `BusinessSolutions.tsx:224` | OK; sem ação (ligado a D2). |
| R10 | `lastModified` de produto sempre `new Date()` | `sitemap.ts:73` | Modelo não expõe `updatedAt` público (grep em `product-repository.ts` = 0). Manter; anotar como limitação. |

## Fora do escopo / decisões do Patrick
| # | Decisão | Origem | Opções |
|---|---------|--------|--------|
| D1 | Entidade legal operadora no footer/Terms (ponto da falência AB 2021) | C24 | Editar Terms/footer no admin. Nenhum código. |
| D2 | Corrigir duplicação de cards no DOM do carrossel da home | G1 | (i) não mexer; (ii) autorizar ajuste técnico que **não muda o visual** (render só slots visíveis). |
| D3 | Nav completa na home | G2 | Institucional. Não recomendo mexer sem design. |
| D4 | Remover "Admin Login" do footer | G4 | (i) desligar toggle no admin (dado CMS); (ii) autorizar mudança do default para `false` no código. |
| D5 | Preço por cliente / listas negociadas | C14 | Exige admin + regra de negócio. Fora. |
| D6 | ERP | C21 | Fora. |
| D7 | Catálogo PDF/CSV geral para download | C10 | Autorizar T3.3 (gera a partir do catálogo público, sem dado novo) ou não. |
| D8 | Campos estruturados pack/pallet no produto | G6 | Exige admin + cadastro. Fora; T2.3 cobre via specs já cadastradas. |
| D9 | Headline/copy da home e das páginas de solução | C1, C4, C5 | Editar no admin, se quiser. |

## Fases de execução

### Fase 1 — Crawlability e SEO do shop (prioridade máxima)
| # | Task | Agent | Files | parallel | Aceite | Est. |
|---|------|-------|-------|----------|--------|------|
| 1.1 | SSR do catálogo: server component lê catálogo e passa `initialCatalog` ao `ShopProvider`/`ShopPageContent`; sem flash de loading quando há dados iniciais | builder-shop | `src/app/[locale]/shop/page.tsx`, `src/contexts/ShopContext.tsx`, `src/contexts/shop/catalog-request.ts`, `src/components/shop/ShopPageContent.tsx`, `src/components/providers/AppProviders.tsx`, `src/lib/shop/catalog-server.ts` (novo) | no (base das demais) | `curl -s https://<host>/en/shop` contém ≥1 nome de categoria e ≥8 nomes de produto e um `<h1>`; `npm test` com teste de hidratação sem erro; e2e smoke `/shop` passa | L |
| 1.2 | Rotas `/shop/c/[category]` e `/shop/c/[category]/[sub]` com filtro pré-aplicado, H1, metadata, canonical, hreflang; `?category=` → 308 | builder-shop | `src/app/[locale]/shop/c/[category]/page.tsx` (novo), `.../[sub]/page.tsx` (novo), `src/lib/shop/category-routes.ts` (novo), `src/components/shop/home/CategoryGrid.tsx`, `DepartmentStrip.tsx`, `src/components/shop/product/ProductDetailView.tsx` (breadcrumb href), `src/components/shop/catalog/FilterChips.tsx` | no (depende 1.1) | `curl /en/shop/c/<slug>` tem H1 = categoria e produtos da categoria; slug inválido → 404; `/en/shop?category=x` → 308 para `/en/shop/c/x`; e2e novo | L |
| 1.3 | PDP: canonical + hreflang + OG + JSON-LD `Product`/`Offer`/`BreadcrumbList` (escape `<`) | builder-shop | `src/app/[locale]/shop/products/[id]/page.tsx`, `src/lib/shop/product-jsonld.ts` (novo) + teste | yes (não toca arquivos de 1.1/1.2) | Rich Results Test valida Product; sem `Offer` em `saleMode=quote`; `<link rel="canonical">` sem query; 4 `hreflang` + `x-default`; teste unitário do builder JSON-LD | M |
| 1.4 | Sitemap: entradas de categoria/subcategoria + `alternates.languages`; `robots noindex` em favorites/compare/checkout/account | builder-shop | `src/app/sitemap.ts`, `src/app/[locale]/shop/{favorites,compare}/page.tsx`, `src/app/[locale]/checkout/page.tsx`, `src/app/[locale]/account/(portal)/layout.tsx` | no (depende do slug helper de 1.2) | `curl /sitemap.xml` lista `/en/shop/c/...` ×4 locales; favoritos/compare retornam `<meta name="robots" content="noindex">` | S |
| 1.5 | OG image default e `openGraph` base no layout | builder-site (técnico) | `src/app/[locale]/layout.tsx`, `public/og-default.png` (asset existente ou derivado do logo) | yes | `curl /en` contém `og:image` absoluto; sem mudança visual | S |
| 1.6 | Remover código morto "lorem" + guard | builder-site (técnico) | `src/lib/lorem.ts`, `src/components/sections/LoremContent.tsx`, `src/components/sections/PageListing.tsx`, `messages/en/common.json` (remover `loremShort`, `loremLink`), `messages/en/pages.json` (remover `lorem*` se houver), `scripts/check-i18n.mjs` ou teste vitest novo `src/__tests__/no-placeholder-copy.test.ts` | yes | grep -i "lorem ipsum" em `src` (fora de `__tests__`) e `messages/en` = 0; teste falha se reaparecer | S |
| 1.7 | Verificar SSR de `/solutions` (sem mudar layout) e reportar | reviewer | — | yes | Relatório: `curl /en/solutions` contém headings das 7 etapas/5 verticais? Se não, abrir task separada para builder-site (técnica) | S |
| 1.8 | i18n das chaves novas da fase 1 | i18n | `messages/{pt-BR,es,zh-CN}/shop.json`, `common.json`, `pages.json` | no (após builders) | `npm run i18n:check` | S |

### Fase 2 — Sinais de conversão no card e PDP (sem dado novo)
| # | Task | Agent | Files | parallel | Aceite | Est. |
|---|------|-------|-------|----------|--------|------|
| 2.1 | Badge de disponibilidade (`in_stock`/`limited`/`on_request`) no card e na aside da PDP | builder-shop | `src/components/shop/catalog/ProductCard.tsx`, `src/components/shop/product/ProductDetailView.tsx`, `src/components/shop/product/StockBadge.tsx` (novo) | yes (com 2.2 em arquivos distintos? **não** — ambos tocam ProductCard → sequencial 2.1→2.2) | Produto `on_request` mostra "Sob consulta"; `limited` mostra "Estoque limitado"; cores só tokens `oboya-*`; snapshot/unit test | S |
| 2.2 | Sinal regional: quando há país selecionado e `enabledCountries[country]` é falso, card mostra "Não disponível em {country}" e desabilita adicionar | builder-shop | `ProductCard.tsx`, `src/lib/shop/market.ts` (helper) | no | Com `?country=BR` produto sem BR exibe o aviso e o botão fica `disabled`; sem país nada muda | S |
| 2.3 | Specs-chave no card (até 2) quando rótulo casa `pack|pallet|units per|pcs|box` (heurística em lib, testada) | builder-shop | `src/lib/shop/key-specs.ts` (novo) + teste, `ProductCard.tsx` | no (após 2.2) | Produto com spec "Units per pallet: 1200" mostra "Pallet 1200" no card; sem spec nada muda | S |
| 2.4 | Linha de expectativa de resposta na aside da PDP e no checkout ("resposta em até 1 dia útil") | builder-shop | `ProductDetailView.tsx`, `src/components/checkout/CheckoutPage.tsx` | no | Texto visível em PDP e checkout; chave única reutilizada | S |
| 2.5 | i18n fase 2 | i18n | `messages/{pt-BR,es,zh-CN}/shop.json`, `checkout.json` | no | `npm run i18n:check` | S |

### Fase 3 — Checkout B2B e atalhos de compra
| # | Task | Agent | Files | parallel | Aceite | Est. |
|---|------|-------|-------|----------|--------|------|
| 3.1 | Pedido de amostra: checkbox "Solicitar amostra" por linha do carrinho/checkout; campo `sampleRequested` por item no payload; API valida boolean; persiste em JSONB (`items[].sampleRequested`) e anexa resumo legível em `message` para o time comercial ver no admin **sem mudar o admin** | builder-shop | `src/components/checkout/CheckoutLineItem.tsx`, `src/components/shop/cart/CartItem.tsx`, `src/contexts/shop/useRfq.ts`, `src/contexts/shop/useShopCommands.ts` (**arquivo compartilhado, um agente**), `src/lib/shop/types.ts`, `src/app/api/shop/rfq/route.ts` | no | Submissão com amostra aparece em `data.items[i].sampleRequested=true` e na mensagem "Amostras: SKU-001"; teste de rota | M |
| 3.2 | Quick order por SKU: textarea "SKU, quantidade" (uma por linha) + botão "Adicionar" na página do carrinho/cotação; resolve SKU no catálogo carregado; linhas inválidas listadas | builder-shop | `src/components/shop/cart/QuickOrderBySku.tsx` (novo), `src/components/shop/cart/QuoteCartSheet.tsx`, `src/components/checkout/CheckoutPage.tsx`, `src/lib/shop/quick-order.ts` (novo) + teste | yes (após 3.1 por `useShopCommands`? não toca → pode paralelizar com 3.1 **somente se** não editar `useShopCommands.ts`; usar `addItem` já exposto) | Colar "SKU-001, 500\nSKU-404, 10" → 1 item adicionado, 1 erro listado; MOQ respeitado via `clampQuantity` | M |
| 3.3 | (se D7 aprovado) Download do catálogo em CSV/PDF gerado do catálogo público, por país/moeda atual | builder-shop | `src/app/api/shop/catalog/export/route.ts` (novo), `src/components/shop/home/TrustStrip.tsx` ou `ShopHeader.tsx` (botão) | yes | Arquivo baixa com SKU, nome, categoria, MOQ, preço (se houver); sem preços de `quote` | M |
| 3.4 | Campos de entrega opcionais no checkout: país de destino (select já existente), porto/cidade (texto ≤80), data desejada (date, ≥ hoje), preferência Incoterm (select FOB/CIF/EXW/DAP/"não sei"); API valida tamanhos/datas; persiste em `data.delivery` e resume em `message` | builder-shop | `src/components/checkout/RfqDetailsForm.tsx`, `CheckoutPage.tsx`, `src/lib/shop/types.ts` (`RfqPayload.delivery?`), `src/app/api/shop/rfq/route.ts` | no (após 3.1, mesmo `route.ts`) | Submissão com campos aparece em `data.delivery.{country,port,desiredDate,incoterm}`; data passada rejeitada 400; campos vazios aceitos; teste de rota | M |
| 3.5 | i18n fase 3 | i18n | `messages/{pt-BR,es,zh-CN}/{shop,checkout}.json` | no | `npm run i18n:check` | S |
| 3.6 | security-reviewer sobre `/api/shop/rfq` (novos campos, limites, injeção em `message`) | security-reviewer | — | no (fim da fase) | Sem findings bloqueantes | S |

### Fase 4 — Dependente de decisão (D2, D4)
| # | Task | Agent | Files | parallel | Aceite | Est. |
|---|------|-------|-------|----------|--------|------|
| 4.1 | (D2=ii) Carrossel da home: renderizar apenas slots `|s| <= VISIBLE` (ou `inert` nos clones), mantendo animação/visual | builder-site (técnico) | `src/components/sections/BusinessSolutions.tsx` | yes | DOM da home contém cada título de card no máximo 1× visível + clones `inert`; visual idêntico (screenshot e2e) | S |
| 4.2 | (D4=ii) Default `adminLogin.enabled=false` | builder-site (técnico) | `src/lib/cms/repositories/footer-repository.ts`, `src/lib/cms/__tests__/site-chrome.test.ts` | yes | Footer sem o link quando CMS não sobrescreve; teste ajustado | S |

### Ordem e paralelismo
- Fase 1: 1.1 → 1.2 → 1.4 (sequencial, builder-shop). Em paralelo: 1.3 (builder-shop, outro worktree **só se** não tocar `ShopPageContent`/`ShopContext`; senão sequencial após 1.1), 1.5, 1.6 (builder-site), 1.7 (reviewer). Depois 1.8 (i18n) → reviewer → security-reviewer não necessário (sem auth/API).
- Fase 2: 2.1 → 2.2 → 2.3 → 2.4 sequencial (todos tocam `ProductCard.tsx`/`ProductDetailView.tsx`). Depois 2.5.
- Fase 3: 3.1 → 3.4 sequencial (`rfq/route.ts`); 3.2 e 3.3 paralelos entre si e com 3.1 desde que não editem `useShopCommands.ts`. Depois 3.5, reviewer, 3.6 security-reviewer (obrigatório: `src/app/api/**`).
- Shared UI (`src/components/ui`, `src/hooks`, `src/types`): não previsto. Se um builder precisar, declarar antes.

## i18n
Novas/alteradas em `messages/en/` (`namespace.path`):
- Fase 1: `shop.category.metaTitle` (`{category}`), `shop.category.metaDescription` (`{category}`, `{count}`), `shop.category.h1Suffix`, `shop.category.notFound`, `shop.home.h1`, `shop.seo.productFallbackDescription` (`{name}`), remover `common.loremShort`, `common.loremLink`, `pages.*.lorem*` (se existirem).
- Fase 2: `shop.card.stockInStock`, `shop.card.stockLimited`, `shop.card.stockOnRequest`, `shop.card.notAvailableIn` (`{country}`), `shop.card.keySpec` (`{label}`, `{value}`), `shop.pdp.responseExpectation`, `checkout.responseExpectation`.
- Fase 3: `shop.cart.sampleRequested`, `shop.cart.sampleHint`, `shop.quickOrder.title`, `shop.quickOrder.placeholder`, `shop.quickOrder.add`, `shop.quickOrder.added` (`{count, plural}`), `shop.quickOrder.invalidLines` (`{count, plural}`), `shop.quickOrder.lineError` (`{line}`, `{sku}`), `shop.catalogExport.button`, `shop.catalogExport.hint`, `checkout.delivery.title`, `checkout.delivery.country`, `checkout.delivery.port`, `checkout.delivery.desiredDate`, `checkout.delivery.incoterm`, `checkout.delivery.incotermOptions.{fob,cif,exw,dap,unknown}`, `checkout.delivery.optionalHint`, `checkout.delivery.dateInPast`.
- Fase 4: nenhuma.
Builders editam só `messages/en/*`; `i18n` espelha pt-BR/es/zh-CN ao final de cada fase.

## Acceptance criteria (globais)
- [ ] `curl -s https://<host>/en/shop | grep -c "<h1"` ≥ 1 e o HTML contém nomes de ≥8 produtos publicados (sem JS).
- [ ] `curl -s https://<host>/en/shop/c/<slug-real>` contém H1 da categoria, `<link rel="canonical">` sem query e 4 `hreflang` + `x-default`.
- [ ] `curl -s https://<host>/en/shop/products/<sku>` contém `application/ld+json` com `"@type":"Product"`, `og:title`, `og:image`, canonical sem query; Rich Results Test sem erros.
- [ ] `curl -s https://<host>/sitemap.xml` lista categorias ×4 locales e produtos publicados; `/shop/favorites`, `/shop/compare`, `/checkout` com `noindex`.
- [ ] grep -ri "lorem ipsum" `src` (excluindo `__tests__`) e `messages/en` = 0.
- [ ] Nenhum arquivo em `src/app/admin/**`, `src/components/admin/**`, `src/app/api/cms/**`, `data/cms` alterado; nenhum texto institucional em `messages/en/{hero,homeCta,aboutPage,solutionsPage,...}.json` alterado; nenhum componente de `src/components/{sections,about,solutions,...}` alterado **exceto** os listados em 1.6 (código morto) e 4.1 (se D2 aprovado).
- [ ] Card mostra MOQ + disponibilidade; com país selecionado mostra indisponibilidade regional quando aplicável.
- [ ] Checkout aceita e persiste campos de entrega e amostra; admin continua exibindo a submissão (campos aparecem no resumo da mensagem).
- [ ] lint + i18n:check + test + build passam; `npm run test:e2e` passa (rotas e UI mudaram); Lighthouse mobile em `/en/shop` e em uma PDP: Performance ≥ 80, SEO ≥ 95 (antes/depois registrados no PR).

## Risks / notes
- **API/segurança**: 3.1 e 3.4 alteram `src/app/api/shop/rfq/route.ts` (campos novos: validar tipos/tamanhos, data ISO, whitelist Incoterm; nunca ecoar HTML; manter rate-limit e Turnstile). Dispara `security-reviewer` obrigatório. Sem migração: tudo em JSONB já existente (`form_submissions.data`, `customer_create_order.submission_data`). RLS intocada.
- **Admin não muda**: campos novos só ficam visíveis no admin via texto anexado em `message`/`notes`; dado estruturado fica em `data.delivery`/`items[].sampleRequested` para uso futuro. Confirmar com Patrick que isso é aceitável (senão, D-nova para admin).
- **SSR do catálogo (1.1)**: risco de divergência entre dados SSR e `/api/shop/catalog` (cache por tag). Reusar exatamente os mesmos readers e `toPublicProduct` (nunca expor preços de `quote`); garantir que `revalidate`/tags da página casem com a rota API. Risco de aumento de TTFB se `readProducts` for lento — medir; manter página estática com ISR por tag como hoje.
- **Rotas de categoria (1.2)**: slugs vêm do CMS (`ShopCategory.slug`, fallback id). Mudança de slug no admin quebra URL → manter redirect por id e `permanentRedirect` como na PDP. Links antigos `?category=` continuam funcionando via 308.
- **Hreflang/canonical**: `metadataBase` já definido; garantir `x-default` → `en`. Não indexar URLs com `?country=`/`?currency=` (canonical limpo).
- **JSON-LD Offer**: preço depende de país/moeda; usar apenas moeda padrão do mercado padrão ou omitir `Offer` para evitar preço enganoso. Nunca para `saleMode=quote` (`toPublicProduct` já zera preços).
- **Arquivos compartilhados (regra 7)**: `src/contexts/shop/useShopCommands.ts` — um agente por vez; `messages/shop.json` — um builder por fase.
- **Fora do escopo documentado**: D1-D9. Nada aqui altera texto/layout institucional sem decisão explícita.
- **Dados não confiáveis**: os textos ChatGPT/Gemini foram usados só como lista de hipóteses; todos os vereditos acima se baseiam em leitura do código em 2026-12-14.

## Revisão do orquestrador (2026-12-14)

Conferido no dev server antes de aprovar o plano:
- Confirmado: `/en/shop` devolve só "Loading catalog…" no HTML (0 links de produto) → F1 é de fato a prioridade.
- Confirmado: PDP (`/en/shop/products/CN-WS-001`) sem JSON-LD, sem canonical, sem og:title e sem hreflang no HTML.
- Confirmado: `/en/solutions` já é SSR (H1 no HTML). Porém a página tem **dois H1** (hero + explorer) → ajuste técnico sem mudança visual: rebaixar o segundo para `<h2>` mantendo as mesmas classes (entra na F1, builder-site, só a tag).
- "Lorem ipsum em /products": o ChatGPT provavelmente leu uma página antiga ainda indexada. Adicionar à F1: redirect permanente (308) de `/products` e `/{locale}/products` para `/{locale}/shop`, para o Google trocar o resultado antigo; após o deploy, o Patrick pode pedir remoção da URL antiga no Search Console.
- SSR do catálogo (T1): cuidado com o payload — renderizar no servidor só a primeira página da listagem (ex.: 24 itens) + links de paginação rastreáveis (`?page=` canônico), mantendo o carregamento completo no cliente, para não piorar o LCP.
- Rotas de categoria novas devem gerar `generateStaticParams` a partir das categorias publicadas e revalidar pelo mesmo tag do catálogo (sem tocar no admin).
- JSON-LD `Offer`: produtos "sob consulta" não podem expor preço (respeitar `toPublicProduct`); usar `availability` + `priceSpecification` só quando houver preço público.
- Medir antes/depois (Lighthouse mobile em /en/shop e numa PDP) e registrar no plano.
- **Achado em produção (corrige o veredito "falso" do Lorem ipsum):** `https://www.oboya-horticulture.com/en/products` responde **200** com título "Not Found" (soft 404) e o HTML de todas as páginas carrega as strings `common.loremShort/loremP1/loremLink` ("Lorem ipsum…") no payload serializado das mensagens. É isso que o ChatGPT leu. Ajustes na F1: (1) rotas inexistentes devem responder **404 real** (ou 308 para `/shop` no caso de `/products`); (2) remover as chaves lorem de `messages/*/common.json` e o código morto (`lorem.ts`, `LoremContent`, `PageListing`); (3) não enviar ao cliente namespaces de mensagens que a página não usa (reduz payload).

## Decisões do Patrick (2026-12-14) e o que será feito

| # | Decisão | O que vou fazer |
|---|---------|-----------------|
| D1 | Entidade legal / falência AB 2021 | Ignorado (fora do plano). |
| D2 | Cards duplicados no carrossel da home | **Corrigir sem mudar o visual**: as cópias extras usadas pela animação ficam ocultas para Google e leitores de tela (`aria-hidden`, `inert`, sem links rastreáveis duplicados). Layout e animação idênticos. |
| D3 | Menu completo na home | **Manter como está.** Nada a fazer. |
| D4 | "Admin Login" no rodapé | **Patrick desliga no admin.** Nada no código. |
| D5 | Preço por cliente | **Backlog (fase 2 futura)**: tabela de preço por empresa no admin, aplicada no shop/cotação quando logado. Não executado agora. |
| D6 | ERP | **Backlog + levantamento**: relatório técnico para **Kingdee** (global) e **QuickBooks** (EUA): APIs disponíveis, autenticação, objetos (produtos, estoque, clientes, pedidos/cotações, faturas), sentido da sincronização, limites, custos/licenças, esforço estimado e arquitetura recomendada (fila + webhooks, site como origem de cotações, ERP como origem de preço/estoque). Entregue em `docs/erp-integration-research.md`. Sem código. |
| D7 | Catálogo para download | **PDF, CSV e Excel**, gerados do catálogo público (sem dado novo; sem preço de itens sob consulta), por categoria ou geral. **Toggle no admin** (configuração do shop): liga/desliga cada formato e um interruptor geral. Padrão: todos desligados. |
| D8 | Embalagem/palete e logística | (1) **Destacar specs já cadastradas** (embalagem, palete, dimensões) no card e no produto. (2) **Campos novos no admin de produtos** no modelo de integração logística, para cálculo de frete futuro: dimensões (C×L×A) e peso por unidade, por caixa/embalagem e por palete, unidades por caixa, caixas por palete, peso bruto/líquido, volume (m³) calculado, NCM/HS code opcional, empilhável. Inclui variações (SKU) quando aplicável, importação/edição em massa (bulk) e migração nova. Exibição pública opcional (só quando preenchido). |
| D9 | Textos da home e soluções | **Só registrar sugestões** (seção abaixo). Nada aplicado. |

### Sugestões de texto dos feedbacks (referência, não aplicadas)
- Headline home: "Growing Solutions. Global Supply. One Partner." (ChatGPT) — apoio: "Oboya provides integrated horticultural solutions, from growing media and packaging to logistics, automation and retail presentation."
- Posicionamento: "One Global Partner for the Horticulture Value Chain."
- Navegação por necessidade do cliente: Growing, Packaging, Logistics & Equipment, Retail & Display, Automation & Technology.
- Confiança: destacar capacidade fabril, QA, certificações, sustentabilidade com documentação, locais, referências, capacidade de entrega.
- Checkout: prazo de resposta explícito ("Regional specialist responds within 24 business hours").

## Execução por etapa (o que será feito)

**Etapa 1 — SEO e rastreabilidade (builder-shop + builder-site só técnico)**
- Catálogo do shop renderizado no servidor (primeira página ~24 itens + paginação rastreável), com H1 e links reais.
- Rotas indexáveis de categoria/subcategoria `/shop/c/[categoria]/[sub]` com redirect 308 de `?category=`; metadata, canonical, hreflang, breadcrumbs.
- PDP: canonical, hreflang, Open Graph, JSON-LD Product/Offer (sem preço p/ sob consulta) + BreadcrumbList.
- Sitemap com categorias; `noindex` em favoritos, comparar, checkout e conta; OG image padrão.
- 404 real em rotas inexistentes (hoje `/en/products` responde 200) e 308 de `/products` → `/shop`; remover strings "Lorem ipsum" e código morto; reduzir mensagens enviadas ao cliente.
- Solutions com um único H1 (segundo vira h2, mesmo visual).
- D2: carrossel da home sem duplicação no HTML.

**Etapa 2 — Sinais de compra no card e no produto (builder-shop)**
- Badge de disponibilidade/estoque (dado já existe), MOQ e specs de embalagem/palete destacados (D8-1).

**Etapa 3 — Checkout B2B e atalhos (builder-shop + security-reviewer)**
- Pedido de amostra, pedido rápido por SKU, campos de entrega (país/porto, data desejada, Incoterm) e expectativa de prazo de resposta (vão no payload/mensagem existente; sem mudar o admin).

**Etapa 4 — Catálogo para download (builder-shop + builder-admin p/ toggles)** — D7.

**Etapa 5 — Dados logísticos de produto (builder-admin + builder-shop, migração nova, security-reviewer)** — D8-2.

**Etapa 6 — Levantamento ERP (pesquisa, sem código)** — D6.

**Fechamento:** i18n, reviewer, checks (lint, i18n:check, test, build, e2e, curl do HTML SSR, Rich Results, Lighthouse antes/depois). Tudo numa branch `feat/feedback-dec-2026` com **Pull Request no GitHub** (link para o Patrick revisar todas as mudanças); merge na main só com aprovação.

## Desvios registrados (execução)
- **T2.2** (pill regional no card): moot — o card não exibe aviso regional; a disponibilidade por país fica na PDP (MarketAvailability) e no filtro de país.
- **T2.3** (specs-chave no card): o card usa apenas os campos estruturados de logística (pack/pallet) quando existem; sem heurística sobre `specs[]` livres.
- **3.3** (export do catálogo): o arquivo não tem coluna de preço (SKU, nome, categoria, MOQ, logística).
- Paginação migrou de `?page=N` para segmento `/shop/page/[n]` e `/shop/c/<cat>[/<sub>]/page/[n]` (proxy 308 de `?page=`), para manter `/shop` estático/ISR.

## Fix loop 1 (review + security)
S1–S5, review 1–14 e nits 15–22 aplicados; ver relatório final do orquestrador.
