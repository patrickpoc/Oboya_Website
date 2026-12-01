# Newsroom: notícias com link externo (cobertura de imprensa)

- status: em andamento (builder-admin tasks 1-4 e 6 feitas; falta task 5 builder-site, i18n, review)
- requested: 2026-12-01 · by: Patrick (via orquestrador)

## Goal
No admin do Newsroom (`/admin/blog/news`, componentes compartilhados `src/components/admin/blog/BlogPostsList.tsx` / `BlogPostEditor.tsx` com `scope="news"`), permitir dois tipos de item: (a) **artigo** (comportamento atual) e (b) **link externo** (matéria de imprensa que abre o site do veículo). Para (b), ao colar a URL o servidor busca a página de forma segura contra SSRF, extrai título, imagem, resumo, data, nome do veículo e idioma, copia a og:image para a biblioteca de mídia e preenche o editor. Título e resumo precisam estar preenchidos e revisados nos 4 locales (en, pt-BR, es, zh-CN) antes de publicar. Rascunhos podem ficar incompletos. No `/news` público, os itens externos aparecem como cards (imagem, título, selo do veículo, data) que abrem a URL externa em nova aba. Eles não têm página `/news/[slug]` e ficam fora do sitemap. As 11 matérias listadas no fim entram em produção por um script de seed idempotente.

## Decisões do usuário (2026-12-01)
- As 11 matérias entram **publicadas** (não rascunho) em `media-coverage`. O seed cria `status: "published"`; isso substitui as menções a "rascunho" na seção 5 e nos critérios do seed.
- Ficam as 11, inclusive as de 2019 e 2023. As #6 e #7 não têm imagem nem data: o script aceita `imageUrl`/`publishedAt` nulos (sem imagem; data = momento do seed). A #11 também não tem imagem.
- A regra "título nos 4 locales para publicar" vale **só para itens com link externo** (artigos normais não mudam).
- O usuário aceita exibir imagens e resumos dos veículos.
- Formato final do JSON do seed: `externalUrl, sourceName, sourceLanguage, publishedAt|null, imageUrl|null, categoryId, slug?, featured, title{4}, excerpt{4}`. O script também valida que cada item tem os 4 títulos antes de publicar.

## Decisões de design

### 1. Modelo de dados (compatível com o que já existe, sem migração)
Os posts ficam no documento `cms_documents` id `blog-posts` (array JSON, `src/lib/cms/server/blog-posts.server.ts`). **Nenhuma coluna nova e nenhuma migração SQL.** Basta estender `CmsBlogPost` (`src/lib/cms/repositories/blog-repository.ts`) com campos opcionais:

| Campo | Tipo | Regra |
|---|---|---|
| `kind` | `"article" \| "external"` | Se ausente, vale `"article"` (`normalizeBlogPost` preenche). Posts antigos não mudam. |
| `externalUrl` | `string?` | Obrigatório quando `kind="external"`. Só `https:`, sem credenciais, ≤ 2048 chars, normalizado (sem `#hash`, host em minúsculas). |
| `sourceName` | `string?` | Nome do veículo (og:site_name, senão o hostname sem `www.`). Obrigatório para publicar um item externo. ≤ 120 chars. |
| `sourceLanguage` | `string?` | BCP-47 curto da matéria original (`en`, `es`, `pt-BR`, `zh-CN` ou outro como `fr`). Só informativo e para o locale de origem no editor. |
| `imageSourceUrl` | `string?` | URL original da og:image (rastreabilidade). O site nunca renderiza essa URL. |

Campos que já existem e são reaproveitados: `title` e `excerpt` (resumo) por locale, `featuredImage` (sempre uma URL da biblioteca de mídia/Supabase), `publishedAt` (data da matéria original), `categoryId` (precisa ser uma categoria com `scope:"news"`), `featured`, `status`, `slug` (gerado do título en; serve de id estável mas não é rota pública). Em itens externos, `body`, `crops`, `relatedPostIds` e `seo` ficam vazios e escondidos no editor.

Regra pura nova, compartilhada por cliente, servidor e (em cópia) pelo script, em `src/lib/cms/news-external.ts`:
- `validateBlogPostForSave(post, categories)` devolve `{ ok } | { errors: [{ field, locales? }] }`.
  - `kind="external"`: `externalUrl` válida, `categoryId` com scope news, `featuredImage` vazio ou URL da biblioteca de mídia (host Supabase / `/uploads` local). Isso evita hotlink que quebraria `next/image`.
  - Se `status` for `published` ou `scheduled` e `kind="external"`: `title` sem espaços sobrando nos **4 locales**. `excerpt` vale "tudo ou nada" (se algum locale tiver resumo, os 4 precisam ter). `sourceName` é obrigatório.
  - `draft`: só a validação estrutural (URL, categoria). Traduções incompletas são aceitas.
- `findIdenticalLocales(localized)` lista os locales cujo texto é idêntico ao de outro locale (provável cópia sem tradução). É **aviso** com confirmação no UI, não bloqueia.
- `normalizeExternalUrl(url)` e `mapHtmlLangToLocale(lang)` (`en*`→en, `pt*`→pt-BR, `es*`→es, `zh*`→zh-CN, outro→null).

Aplicação da regra: no `POST /api/cms/blog-posts` **antes** de `submitOrApply` (assim não nasce change-request inválido; responde 400 com `{ error, fields }`) e, como defesa, em `saveBlogPostDurable`. O applier de aprovações (`approval-appliers.server.ts`) também passa por `saveBlogPostDurable`, então **não** é preciso mexer no applier, que está em edição por outro agente.

### 2. Endpoint de preview de URL
`POST /api/cms/blog-posts/preview-link`, body `{ url }`.
- Auth: `cmsGuard("blog","edit")`.
- Rate limit: `checkInMemoryRateLimit("link-preview:<userId>", { max: 20, windowMs: 10 min })` → 429 com `Retry-After`. A importação de imagem continua passando pelo freio global `assertImportBrake`. O limite em memória vale por instância, o que é aceitável para um endpoint autenticado de admin.
- Fetch HTML seguro: o núcleo de `src/lib/security/safe-remote-image.ts` sai para `src/lib/security/safe-remote-fetch.ts` (parse da URL: https, porta 443, sem credenciais, bloqueio de localhost/.local/.internal; DNS com todos os endereços públicos e conexão fixada neles; redirects manuais, no máximo 3, revalidados a cada salto; um orçamento de timeout único). `fetchRemoteImage` vira um wrapper com **comportamento e testes atuais inalterados**. Entra um novo `fetchRemoteHtml(url)`:
  - `Accept: text/html,application/xhtml+xml`; content-type tem que ser `text/html` ou `application/xhtml+xml`, senão 422.
  - Teto de 2 MB lidos. A leitura para cedo quando aparece `</head>` e a conexão é fechada. Se o teto estourar antes do `</head>`, usa o prefixo já lido (não rejeita), porque os meta ficam no head.
  - `Accept-Encoding: identity`. Se o servidor mandar mesmo assim `gzip`/`br`/`deflate`, descomprime em stream e conta os bytes **descomprimidos** contra o mesmo teto (proteção contra zip bomb). Qualquer outro encoding: 422.
  - Charset vem do header ou do `<meta charset>` e é decodificado com `TextDecoder` (utf-8, iso-8859-1, windows-1252). Se falhar, usa utf-8.
  - Timeout de 10 s. UA honesto: `OboyaCMS-LinkPreview/1.0 (+https://www.oboya-horticulture.com)`.
- Parser (`src/lib/cms/link-metadata.ts`, puro, **sem dependência nova**): extrator tolerante de `<meta>`/`<link>`/`<title>`/`<html lang>` limitado ao `<head>`, com decode de entidades (nomeadas comuns e numéricas), remoção de tags e colapso de espaços. Precedência:
  - título: `og:title` > `twitter:title` > `<title>`
  - resumo: `og:description` > `description` > `twitter:description`
  - imagem: `og:image:secure_url` > `og:image` > `twitter:image`, resolvida contra a URL final
  - data: `article:published_time` > JSON-LD `datePublished` (`<script type="application/ld+json">`, cada bloco até 100 KB, `JSON.parse` em try) > `<time datetime>` no head
  - veículo: `og:site_name` > hostname sem `www.`
  - idioma: `<html lang>` > `og:locale` > `content-language`

  Limites de tamanho: título 300, resumo 1000, veículo 120 caracteres.
- Imagem: se houver URL de imagem, `importRemoteImageToLibrary(imageUrl, { folder: FOLDER_WEBSITE_FILES })` (mesmo caminho do bulk import, com dedupe pela tag `src:<sha>`). Uma falha de imagem **não** derruba o preview: volta `imageError` e o admin sobe a imagem manualmente.
- Resposta (nunca devolve HTML bruto):
  `{ finalUrl, title, description, siteName, publishedAt (ISO|null), language (raw|null), suggestedLocale (CmsLocale|null), image: { url, id } | null, imageSourceUrl|null, imageError|null, duplicateOf: { id, slug } | null }`.
  `duplicateOf` vem de comparar com `normalizeExternalUrl` dos posts existentes. A UI só avisa, não bloqueia.
- Erros: URL inválida dá 400. `RemoteFetchError` (host bloqueado, HTTP ≠ 200, tipo errado, timeout) dá 422 com mensagem genérica, sem eco de IP ou cabeçalho. O resto dá 500 genérico com log só do `message`.
- `export const dynamic = "force-dynamic"`, `maxDuration = 60`.

### 3. Traduções
- **Não existe serviço de tradução no repo** (busca por translate/deepl/openai em `src/` não acha nada além de `pickLocalized`). Por isso **não haverá botão "traduzir"** e o preenchimento dos outros locales é manual. Adicionar um serviço de tradução seria uma dependência nova com segredo e fica fora do escopo.
- Comportamento do editor depois de "Buscar dados":
  - Determina o locale de origem por `suggestedLocale`. Se o idioma for outro, o admin escolhe o locale de origem; se não escolher, nenhum campo é preenchido.
  - O título e o resumo extraídos entram **só no locale de origem**, e só se o campo estiver vazio. Para sobrescrever é preciso confirmar.
  - Um painel "Extraído da página" (somente leitura) mostra título e resumo originais, com botões "Copiar para {locale}" que servem de base para traduzir manualmente.
  - As abas de `LocaleFieldTabs` mostram um indicador por locale (vazio / preenchido / idêntico a outro locale).
- Regra de publicação (cliente e servidor): status `published`/`scheduled` exige título nos 4 locales e resumo "tudo ou nada". O botão Salvar com status publicado mostra os locales faltantes e não envia. Se algum texto for idêntico ao de outro locale, abre um diálogo de confirmação ("os textos de X e Y são idênticos; confirmar que foram revisados?").
- Rascunho salva sempre, desde que a URL e a categoria sejam válidas.

### 4. Renderização pública
- `/news` (`NewsPageContent`): para `kind="external"`, `BlogCard` e `BlogFeaturedHero` recebem `externalHref` e `sourceLabel` e passam a renderizar `<a href target="_blank" rel="noopener noreferrer">` em vez do `Link` interno. Ícone `ExternalLink` (lucide) e texto `sr-only` "(abre em nova aba)". O selo do veículo usa os tokens `oboya-*`. A data é `publishedAt`. No hero, o CTA passa a ser "Ler em {source}".
- Destaque: `pickFeaturedPost` já pode escolher um item externo, inclusive pelo fallback `posts[0]`, e o hero precisa funcionar nos dois casos. Não muda a regra de escolha.
- `/news/[slug]` e `/blog/[slug]`: item externo → **`notFound()`** (decisão). Assim o site não vira redirecionador e não existe página rasa indexável. Os itens são novos, então nenhum link antigo quebra. `generateStaticParams` das duas rotas e `generateMetadata` ignoram externos.
- `src/app/sitemap.ts`: exclui `kind="external"`.
- `src/components/sections/NewsSection.tsx` (preview da home, hoje sem uso público confirmado): `href` = `externalUrl` com flag `external`, e `News.tsx` abre em nova aba. Fica no escopo como defesa.
- `/blog` já filtra os posts de news, então os externos não aparecem lá.

### 5. Seed das 11 matérias (produção)
Opção escolhida: **script único `scripts/seed-newsroom-links.mjs`** alimentado por `data/newsroom-links.json`, criando tudo como **rascunho**. A publicação é feita pelo admin, item a item, depois da revisão das traduções. É a opção mais segura: os itens passam pelo gate de validação, pela política de aprovação e pelo `revalidateBlogPages`, e nada fica público sem revisão humana. SQL direto foi descartado (imagens no Storage não dão para fazer em SQL, e não teria validação).
- Formato do JSON (array):
  `{ externalUrl, sourceName, sourceLanguage, publishedAt: "YYYY-MM-DD", imageUrl, categoryId: "media-coverage", title: {en,pt-BR,es,zh-CN}, excerpt: {en,pt-BR,es,zh-CN}, featured?: false }`.
  Um `data/newsroom-links.example.json` com 1 item fictício documenta o formato.
- Comportamento do script:
  - **Dry-run por padrão**: imprime o plano por item (criar / já existe, que é idempotente por `normalizeExternalUrl`, e os locales faltantes). `--send` executa.
  - Lê `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` de `.env.local` (mesmo padrão de `scripts/seed-map-locations.mjs`). Nunca imprime a chave.
  - `--project-ref <ref>` é obrigatório com `--send` e precisa bater com o host da URL. Isso evita gravar no projeto errado.
  - Imagens: baixa `imageUrl` (https, ≤ 4 MB, magic bytes jpeg/png/webp), re-encoda com `sharp` (rotate, largura máx. 1920, webp, sem metadata) e sobe para o bucket `cms-media` no mesmo padrão de path de `storeMediaViaSupabaseServer`. Insere a linha em `cms_media` com tags `["upload","imported-from-url", src:<sha256(url)[0:24]>]`, mesmo algoritmo de `sourceUrlTag`, então é reutilizável e idempotente. Se a imagem falhar, cria o item sem imagem e avisa.
  - Garante que a categoria `media-coverage` (`scope:"news"`) exista em `cms_documents/blog-categories`. Se não existir, adiciona com os nomes dos defaults.
  - Escrita em `cms_documents/blog-posts` com concorrência otimista: lê `data` + `updated_at`, faz o merge (append dos novos, sem tocar nos existentes) e dá `update ... eq('updated_at', anterior)`. Com 0 linhas afetadas, aborta. Antes de gravar, salva um backup do documento anterior em `os.tmpdir()` e imprime o caminho.
  - Status `draft`. `kind:"external"`, `id` = `news-ext-<sha8(url)>`, `slug` = slugify(title.en), `author` = "", `sortOrder` indefinido (ordena por data).
  - O script não invalida cache. Como tudo nasce rascunho, nada público muda até a publicação pelo admin, que revalida.
- Categoria: as 11 vão para **`media-coverage`** ("Media Coverage", já nos defaults com scope news). Nenhuma vai como `featured`. O usuário decide depois.
- Quem produz `data/newsroom-links.json`: o **orquestrador**, depois que o endpoint/parser existir (rodando o parser localmente nas 11 URLs) ou buscando as páginas. Ele escreve as traduções dos 4 locales como **rascunho de tradução**, com resumo próprio curto (1–2 frases), sem copiar o og:description de terceiros. Expectativas a confirmar no fetch:

| # | URL (host) | Veículo esperado | Idioma |
|---|---|---|---|
| 1 | floraldaily.com/article/9868405 | FloralDaily | en |
| 2 | portafolio.co/…-494914 | Portafolio | es |
| 3 | agronegocios.co/…-4372937 | Agronegocios | es |
| 4 | floraldaily.com/article/9536729 | FloralDaily | en |
| 5 | hortidaily.com/article/9068581 | HortiDaily | en |
| 6 | gardencentermag.com/news/bioglitter-… | Garden Center Magazine | en |
| 7 | nurserymag.com/news/oboya-horticulture-… | Nursery Management | en |
| 8 | altavoz.pe/economia/oboya-usa-… | Altavoz | es |
| 9 | revistaeconomia.com/oboya-fortalece-… | Revista Economía | es |
| 10 | revistacultivar.com.br/noticias/oboya-abre-… | Revista Cultivar | pt-BR |
| 11 | noti.mx/2026/04/20/… | Noti.mx | es (data 2026-04-20 pela URL) |

  Sites com anti-bot ou paywall (provavelmente portafolio e agronegocios) podem dar 403. Nesses casos o orquestrador preenche manualmente título, data e imagem (a imagem pode ser baixada pelo usuário e colocada como `imageUrl` de outro host https, ou subida depois no admin).

**Ações do usuário:**
1. Aprovar este plano.
2. Revisar e corrigir as traduções em `data/newsroom-links.json` (ou depois, no admin).
3. Rodar `node scripts/seed-newsroom-links.mjs` (dry-run), conferir e então `node scripts/seed-newsroom-links.mjs --send --project-ref <ref-prod>` com a service role de produção em `.env.local`.
4. No admin `/admin/blog/news`, abrir cada item, validar os 4 locales e publicar. Se a política de aprovação de `blog` exigir, aprovar.
5. Fazer o deploy do código antes do passo 4. Sem o código, o site atual trataria os itens como artigos, mas como são rascunhos nada aparece. O deploy pode vir antes ou depois do seed, desde que venha antes de publicar.
6. Confirmar que tem direito de exibir as og:images e os resumos de terceiros (ver Riscos).

## Tasks
| # | Task | Agent | Files | parallel |
|---|------|-------|-------|----------|
| 1 | Extrair o núcleo SSRF para `safe-remote-fetch.ts`, manter `fetchRemoteImage` idêntico (testes atuais passam sem alteração) e adicionar `fetchRemoteHtml` (tipos html/xhtml, parada em `</head>`, teto 2 MB, descompressão com teto, charset, timeout 10 s) com `RemoteFetchError` de mensagens neutras. Testes novos com transport/lookup injetados: IP privado, rebinding misto, redirect para privado, porta ≠ 443, http, content-type errado, gzip bomb, timeout, truncamento no teto. | builder-admin (gatilho security-reviewer) | `src/lib/security/safe-remote-fetch.ts` (novo), `src/lib/security/safe-remote-image.ts`, `src/lib/security/__tests__/safe-remote-fetch.test.ts` (novo) | yes (com 2, 5) |
| 2 | Modelo e regras puras: estender `CmsBlogPost` + `normalizeBlogPost` (default `kind:"article"`, limpa campos externos inválidos); `news-external.ts` (`validateBlogPostForSave`, `findIdenticalLocales`, `normalizeExternalUrl`, `mapHtmlLangToLocale`, `isExternalPost`); parser `link-metadata.ts`. Testes com fixtures HTML (og completo, só `<title>`, JSON-LD, entidades, lang pt-BR/es/zh, og:image relativa, head truncado). | builder-admin | `src/lib/cms/repositories/blog-repository.ts`, `src/lib/cms/news-external.ts` (novo), `src/lib/cms/link-metadata.ts` (novo), `src/lib/cms/__tests__/news-external.test.ts` (novo), `src/lib/cms/__tests__/link-metadata.test.ts` (novo) | yes (com 1) |
| 3 | Servidor: `link-preview.server.ts` (fetchRemoteHtml → parser → `importRemoteImageToLibrary` → duplicate check), rota `preview-link` (guard, rate limit, validação do body, mapeamento de erros), validação em `POST /api/cms/blog-posts` antes de `submitOrApply` (400 + `fields`) e defesa em `saveBlogPostDurable`. Testes da rota no estilo de `media/import-url/__tests__` (401/403, 400, 429, 422, sucesso sem HTML na resposta, falha de imagem não fatal) e do 400 de publicação incompleta. | builder-admin (gatilho security-reviewer) | `src/lib/cms/server/link-preview.server.ts` (novo), `src/app/api/cms/blog-posts/preview-link/route.ts` (novo), `src/app/api/cms/blog-posts/preview-link/__tests__/route.test.ts` (novo), `src/app/api/cms/blog-posts/route.ts`, `src/lib/cms/server/blog-posts.server.ts`, `src/app/api/cms/blog-posts/__tests__/validation.test.ts` (novo) | no (depende de 1, 2) |
| 4 | Admin UI. Lista news: botão dividido "Novo artigo" / "Adicionar link externo" (`/admin/blog/news/new?type=external`), selo "Externo" + veículo, selo "Traduções incompletas". Editor: com `kind="external"`, card com URL + "Buscar dados", veículo, idioma de origem, painel "Extraído da página" com "Copiar para {locale}", indicador por locale, esconde body/crops/related/SEO, bloqueio de publicação + diálogo de idênticos, link "Abrir original". `kind` imutável depois de criado. Chaves en em `admin.json`. **Começa só depois que o agente de header/footer liberar `messages/en/admin.json`.** | builder-admin | `src/components/admin/blog/BlogPostsList.tsx`, `src/components/admin/blog/BlogPostEditor.tsx`, `src/components/admin/blog/ExternalLinkFields.tsx` (novo), `src/components/admin/blog/LocaleCompleteness.tsx` (novo), `messages/en/admin.json` | no (depende de 3; espera admin.json) |
| 5 | Público: card/hero externos (nova aba, `rel="noopener noreferrer"`, sr-only, selo do veículo), `notFound()` para externos em `/news/[slug]` e `/blog/[slug]` + exclusão em `generateStaticParams`, sitemap sem externos, `NewsSection`/`News` com link externo. Chaves en em `newsPage.json`. Teste unitário de filtro do sitemap / helper e smoke e2e do card externo, se houver fixture. | builder-site | `src/components/news/NewsPageContent.tsx`, `src/components/blog/BlogCard.tsx`, `src/components/blog/BlogFeaturedHero.tsx`, `src/app/[locale]/news/[slug]/page.tsx`, `src/app/[locale]/blog/[slug]/page.tsx`, `src/app/sitemap.ts`, `src/components/sections/NewsSection.tsx`, `src/components/sections/News.tsx`, `messages/en/newsPage.json` | yes (com 3, 4, 6; depende só dos tipos/helpers da task 2) |
| 6 | Script de seed `seed-newsroom-links.mjs` (dry-run padrão, `--send`, `--project-ref`, idempotência por URL, upload de imagem + `cms_media`, categoria `media-coverage`, concorrência otimista, backup, status draft) + `data/newsroom-links.example.json`. A lógica de validação replica `validateBlogPostForSave` (comentário apontando a fonte). | builder-admin | `scripts/seed-newsroom-links.mjs` (novo), `data/newsroom-links.example.json` (novo) | yes (com 4, 5; depende de 2) |
| 7 | Produzir `data/newsroom-links.json` com as 11 matérias (dados extraídos + rascunho de tradução nos 4 locales, resumo próprio curto). Não é código. | orquestrador (revisão do usuário) | `data/newsroom-links.json` (novo) | yes (depois de 2) |
| 8 | Espelhar as chaves novas de `admin` e `newsPage` em pt-BR, es, zh-CN. | i18n | `messages/{pt-BR,es,zh-CN}/admin.json`, `messages/{pt-BR,es,zh-CN}/newsPage.json` | no (depois de 4 e 5) |
| 9 | Review geral + **security-reviewer** (fetch de saída novo, `src/lib/security`, `src/app/api/cms/**`, script com service role). | reviewer, security-reviewer | diff inteiro | no |

Área compartilhada declarada: nenhum arquivo de `src/components/ui`, `src/hooks` ou `src/types` muda. `LocaleFieldTabs` (`src/components/admin/forms`) só é consumido, não editado. Se precisar de badge nas abas, fica em `LocaleCompleteness.tsx`.
Arquivos que **não** devem ser tocados (estão em edição por outro agente): `src/lib/cms/readers/index.ts`, `src/lib/cms/server/approval-appliers.server.ts`, `src/lib/cms/approvals/change-types.ts`, os arquivos de header/footer e `messages/en/admin.json` até que esse agente termine.

## i18n
Chaves novas em `messages/en/` (`namespace.path`):

`admin` (blog):
- `admin.blog.newsPosts.newArticle`
- `admin.blog.newsPosts.newExternalLink`
- `admin.blog.newsPosts.externalBadge`
- `admin.blog.newsPosts.missingTranslationsBadge`
- `admin.blog.postEditor.kind.label`
- `admin.blog.postEditor.kind.article`
- `admin.blog.postEditor.kind.external`
- `admin.blog.postEditor.external.cardTitle`
- `admin.blog.postEditor.external.urlLabel`
- `admin.blog.postEditor.external.urlHint`
- `admin.blog.postEditor.external.fetch`
- `admin.blog.postEditor.external.fetching`
- `admin.blog.postEditor.external.fetched`
- `admin.blog.postEditor.external.fetchFailed`
- `admin.blog.postEditor.external.rateLimited`
- `admin.blog.postEditor.external.imageImportFailed`
- `admin.blog.postEditor.external.duplicateWarning`
- `admin.blog.postEditor.external.overwriteConfirm`
- `admin.blog.postEditor.external.sourceName`
- `admin.blog.postEditor.external.sourceLanguage`
- `admin.blog.postEditor.external.sourceLanguageOther`
- `admin.blog.postEditor.external.extractedPanel`
- `admin.blog.postEditor.external.copyToLocale` (`{locale}`)
- `admin.blog.postEditor.external.openOriginal`
- `admin.blog.postEditor.translations.complete`
- `admin.blog.postEditor.translations.missing` (`{locales}`)
- `admin.blog.postEditor.translations.publishBlocked` (`{locales}`)
- `admin.blog.postEditor.translations.identicalWarning` (`{locales}`)
- `admin.blog.postEditor.translations.confirmReviewed`

`newsPage`:
- `newsPage.external.readOn` (`{source}`)
- `newsPage.external.opensInNewTab`

Mensagens de erro do servidor continuam em inglês (padrão atual das rotas). O UI mapeia status 400/422/429 para as chaves acima.

## Acceptance criteria
- [ ] Posts antigos (sem `kind`) continuam aparecendo e abrindo igual. `normalizeBlogPost` devolve `kind:"article"` para eles (teste).
- [ ] Em `/admin/blog/news`, "Adicionar link externo" abre o editor em modo externo. Colar uma das 11 URLs e clicar em "Buscar dados" preenche título e resumo no locale de origem, veículo, idioma, data e imagem (da biblioteca de mídia, URL do Supabase).
- [ ] A resposta de `preview-link` nunca contém HTML. Título e resumo vêm sem tags e respeitam os limites de tamanho (teste).
- [ ] `preview-link` sem sessão dá 401. Sem `blog:edit` dá 403. URL `http://`, `https://127.0.0.1`, `https://localhost`, `https://x:8443`, host que resolve para IP privado, redirect para IP privado: todos 400/422 (testes com lookup/transport injetados).
- [ ] A 21ª chamada em 10 min pelo mesmo usuário dá 429 com `Retry-After` (teste).
- [ ] Resposta gzip que descomprime acima de 2 MB não estoura a memória: é truncada ou rejeitada (teste). Um `Content-Type: application/json` dá 422.
- [ ] Os testes existentes de `safe-remote-image` e de `media/import-url` passam sem alteração.
- [ ] Uma falha da og:image (ex.: avif, > 4 MB) devolve o preview com `imageError` e deixa o upload manual disponível.
- [ ] Salvar um item externo como **rascunho** com só o título en funciona.
- [ ] Salvar como **publicado** com qualquer locale de título vazio é bloqueado no cliente (mensagem com os locales) **e** dá 400 no servidor com `fields` (teste da rota). Resumo parcial (ex.: 2 de 4 locales) também bloqueia.
- [ ] Títulos idênticos entre locales mostram o diálogo de confirmação antes de publicar.
- [ ] Item externo com `featuredImage` fora da biblioteca de mídia ou com categoria de scope `blog` é rejeitado com 400.
- [ ] Em `/en/news`, o card externo mostra imagem, título, selo do veículo e data. O link tem `href` = URL externa, `target="_blank"`, `rel="noopener noreferrer"` e texto sr-only. O hero funciona quando o destaque é externo.
- [ ] `/en/news/<slug-externo>` e `/en/blog/<slug-externo>` dão 404. `sitemap.xml` não contém slugs externos.
- [ ] `node scripts/seed-newsroom-links.mjs` sem flags não grava nada e lista as 11 ações. Rodar `--send` duas vezes cria os 11 itens uma única vez (idempotente) como `draft` em `media-coverage`, com imagens na biblioteca (tag `imported-from-url`). `--send` sem `--project-ref` correto aborta.
- [ ] O script aborta sem gravar se `blog-posts` mudou entre a leitura e a escrita.
- [ ] `npm run i18n:check` passa com as chaves novas nos 4 locales.
- [ ] lint + i18n:check + test + build passam. `npm run test:e2e` passa (a UI pública mudou).

## Risks / notes
- **Segurança (security-reviewer obrigatório):** fetch de saída novo controlado pelo admin (SSRF), refatoração em `src/lib/security/safe-remote-image.ts`, rota nova em `src/app/api/cms/**`, descompressão de resposta remota e script que usa `SUPABASE_SERVICE_ROLE_KEY` em produção (fora do RLS por natureza). Nada de `NEXT_PUBLIC_` novo e nenhuma env nova. O script lê `.env.local` mas não imprime valores.
- **Não é open redirect:** a decisão de `notFound()` evita que o site redirecione. Os links externos ficam só em `<a>` com `rel="noopener noreferrer"`. `externalUrl` aceita só https, sem `javascript:`/`data:`.
- **XSS:** título e resumo extraídos são texto puro (tags removidas). O público renderiza como texto, sem `dangerouslySetInnerHTML`.
- **Direitos autorais/marca:** exibir a og:image e o resumo de veículos de terceiros. Recomendado: resumo próprio curto e crédito do veículo no selo. **O usuário precisa confirmar** que pode usar as imagens.
- **Anti-bot/paywall:** alguns veículos podem responder 403/challenge ao fetch do servidor. O caminho manual (preencher campos + upload de imagem) tem que funcionar sempre.
- **Rate limit em memória** vale por instância serverless. Aceitável para rota autenticada de admin, e o freio global de importação de imagem continua.
- **Concorrência:** a gravação em `blog-posts` é read-modify-write do array inteiro. O script usa concorrência otimista e backup. O admin já faz leitura estrita antes de salvar.
- **Sequenciamento:** outro agente está editando header/footer, `messages/en/admin.json`, `readers/index.ts`, `approval-appliers.server.ts` e `change-types.ts`. A task 4 só começa quando `admin.json` estiver livre. Este plano não toca nos outros três. O i18n roda uma vez no fim (task 8).
- **Sem migração SQL e sem dependência nova** (parser escrito à mão; `sharp` e `@supabase/supabase-js` já existem). Se o builder preferir `htmlparser2` (hoje só transitivo via `sanitize-html`), precisa justificar no relatório como dependência nova direta.
- Pergunta em aberto (não bloqueia): estender a regra de "4 locales obrigatórios para publicar" também aos artigos normais? Este plano restringe a regra aos externos.
