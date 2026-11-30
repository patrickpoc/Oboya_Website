# Exportação do catálogo de produtos para o Oboya_CRM (Fase 3, Contrato B)

- status: implementado
- aprovado: Patrick aprovou o plano e as propostas D1–D10 como escritas em 2026-11-30
- requested: 2026-11-30 · by: Patrick (orquestrador)

## Objetivo
O Oboya_CRM puxa o catálogo completo do site via `GET {SITE}/api/integrations/crm/products?cursor=<opaco>&limit=<1..200>`, assinado com HMAC (`CRM_CATALOG_SECRET`). A resposta traz **todos** os produtos (incluindo rascunhos e soft-deleted), paginados por keyset estável `(updated_at, id) ASC`, para o CRM fazer sincronização completa ou incremental. O **Contrato B é fixo**. Onde o código atual o torna impossível ou ambíguo, o ponto está em "Divergências" e não foi adaptado. Sem `CRM_CATALOG_SECRET` a rota responde 503 e nada mais muda no site. Fora de escopo: UI no admin, push do site para o CRM e alterações nos arquivos da Fase 2.

## Fatos levantados no código (base do plano)
- **Tabela** `public.cms_products` (`20260819_marketplace_products.sql`): `id text pk`, `updated_at timestamptz not null default now()`, `created_at`, `deleted_at`, `purge_at`, `brand_id text not null`. RLS ligada: `anon` só lê `published and deleted_at is null`. Para ver rascunhos e excluídos é preciso o **service role** (`createServiceClient()` / `isServiceRoleConfigured()` de `src/lib/supabase/admin`, mesmo padrão de `src/app/api/cron/purge-product-history/route.ts`).
- **Trigger de `updated_at` já existe**: `trg_touch_cms_products_updated_at` (`before update ... for each row`, `new.updated_at = now()`), criado em `20260819_marketplace_products.sql:43-57`. Ele cobre todo `UPDATE`, qualquer que seja a origem:
  - `saveProduct` → `upsert(productToRow(...))` (`writes.server.ts:22`). Em Postgres, `INSERT ... ON CONFLICT DO UPDATE` dispara os triggers `BEFORE UPDATE` na linha em conflito. Num insert novo vale o `default now()`. `productToRow` não envia `updated_at`.
  - `updateProductColumns` (bulk de referências e preços, `writes.server.ts:52-92`): `update(...)` por id → trigger.
  - `softDeleteProduct` / `restoreProduct` (`writes.server.ts:163-187`): `update` → trigger.
  - SQL editor / service role: o trigger é de tabela e vale para qualquer sessão (exceto `session_replication_role = replica`, que ninguém usa aqui).
  - O trigger sobrescreve qualquer `updated_at` explícito que a app enviar. Isso é o comportamento desejado, e hoje nenhum código de produto escreve `updated_at` (grep em `src/lib/cms`).
  - **Conclusão: não é preciso migração de trigger.** O plano só inclui um teste de regressão documental (critério de aceite) e a verificação em produção (`select tgname from pg_trigger where tgrelid = 'public.cms_products'::regclass`).
- **`now()` é o início da transação.** Um `UPDATE` em massa no SQL editor (ou várias linhas numa transação) grava o **mesmo** `updated_at` em todas as linhas, o que gera empates. Por isso o desempate por `id` é obrigatório. `hardDeleteProduct` e a purga (`reads.server.ts:361`, `purge_at <= now`) **apagam a linha**, que some do export (ver Divergências D4).
- **Índice existente** `cms_products_updated_at_id_idx` = `(updated_at desc, id)` (`20261125_cms_products_history.sql:32`). Ordem física: `updated_at` DESC, `id` ASC. Lido de trás para frente dá `updated_at` ASC, `id` **DESC**. Nenhuma das duas direções bate com `ORDER BY updated_at ASC, id ASC`. O Postgres poderia usar o índice ao contrário com *incremental sort* nos empates (PG ≥ 13), mas isso não é um index scan puro com `LIMIT` e paradas antecipadas. **Plano: nova migração com índice `(updated_at, id)` ASC** (tarefa 1). A tabela é pequena (milhares de linhas), então o ganho é modesto, mas o custo também. O índice deixa o plano previsível, e um `LIMIT 101` para depois de ~101 tuplas.
- **Filtro de keyset via PostgREST.** O PostgREST não suporta comparação de tupla `(a,b) > (x,y)`. A forma equivalente é `or=(updated_at.gt.X,and(updated_at.eq.X,id.gt.Y))`. Sozinha, essa forma OR não vira condição de índice. Por isso a rota adiciona um filtro redundante `updated_at.gte.X`, que vira `Index Cond` no índice ASC. O OR fica como filtro residual sobre poucas linhas (só os empates em X).
- **Precisão do timestamp.** `timestamptz` guarda microssegundos. O PostgREST devolve strings como `2026-11-30T12:34:56.123456+00:00`. Um `Date` do JS trunca para milissegundos, e reenviar o valor truncado causaria **pular** linhas (`.123456` > `.123`, com `eq` falhando e `gt` passando sobre as do mesmo ms) ou **duplicá-las**. Logo o cursor carrega a **string exata do banco**, sem nunca passar por `Date`. O `updatedAt` dos itens também é a string crua.
- **`rowToProduct`** (`src/lib/cms/server/products/row.server.ts:60`) normaliza: `moq ≥ 1`, `name`/`shortDescription` com as 4 locales (default `""`), `prices`/`availability`/`enabledCountries` como objeto, `tags` como array, `saleMode` `"quote"|"stock"`, `stockStatus` default `in_stock`, `unlimitedStock` default `true` e `colorVariants` via `normalizeColorVariants`. `ProductRow` **não tem** `brand_id` nem `updated_at`, e `rowToProduct` troca `images` vazio por `[""]`. Por isso a rota usa seu **próprio** select e mapper, que reaproveitam os helpers puros `parseArray`, `parseObject` e `normalizeColorVariants` em vez de `rowToProduct` inteiro (ele traz `description`/`seo`/`documents`/`boost`, que o contrato exclui).
- **`sale_mode`** é coluna "opcional" (`OPTIONAL_COLUMNS` em `row.server.ts`, com retry via `disableMissingOptionalColumn`/`withoutDisabledColumns`). A rota reusa esse mecanismo e, se a coluna faltar, usa `saleMode: "stock"` (mesmo default de `rowToProduct`).
- **Marca**: `20261106_cms_products_brand_id_default.sql` mudou o default para `''`, e o código parou de ler e gravar `brand_id`. Produtos antigos guardam o id legado. Os novos têm `''`.
- **Imagens**: `images` é `jsonb` de strings, e pode conter caminhos relativos (`/assets/logo.svg` em `data/shop/products.json`) ou URLs absolutas do Storage. `buildDefaultColorVariant` usa `product.images[0]` como imagem principal da cor base. Variantes têm `image` próprio, e `featuredColorId` muda a cor exibida na vitrine.
- **Cores**: `normalizeColorVariants` produz `{ id, name (string, fallback en), nameI18n {en,pt-BR,es,zh-CN}, sku, moq, color, image, prices, sortOrder }`, ordenado por `sortOrder`. A cor base (`__default__`) **não** está em `color_variants`: é sintetizada a partir de `default_color`/`default_color_name`.
- **Rate limit**: `src/lib/security/rate-limit.ts` só tem `assertFormRateLimit` e `assertCareersApplyRateLimit`, ambos contando linhas de tabelas de formulário (por e-mail/ipHash). **Nenhum helper genérico é reutilizável** para uma rota de leitura autenticada (ver D6).
- **Comparação em tempo constante**: `src/lib/crm/bearer.ts` (Fase 2, não commitado) faz `timingSafeEqual` sobre digests sha256 de um header Bearer. A lógica aqui é outra (HMAC de uma mensagem canônica), então **não importamos de `src/lib/crm`**. O novo helper fica em `src/lib/security` com o mesmo padrão (`timingSafeEqual` sobre buffers de tamanho igual, digest para igualar tamanhos).
- **Proxy**: `src/proxy.ts` exclui `/api` do matcher, então a rota não passa por locale nem auth do proxy.
- **Route handlers**: ver `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md` e `.../03-api-reference/03-file-conventions/route.md` antes de codar (GET não é cacheado por padrão no Next 16, mas manter `export const dynamic = "force-dynamic"` como nos crons e `Cache-Control: no-store` explícito).

## Decisões de desenho
1. **Ordem das verificações na rota** (nenhum detalhe vaza antes da autenticação):
   1. `CRM_CATALOG_SECRET` ausente ou com menos de 32 caracteres → **503** `{ "error": "not_configured" }`.
   2. Assinatura ausente, malformada, fora da janela ou incorreta → **401** `{ "error": "unauthorized" }` (corpo idêntico em todos os casos, sem `WWW-Authenticate` com detalhes e sem log do valor recebido).
   3. Rate limit → **429** com `Retry-After`.
   4. Validação de `limit`/`cursor` → **400** `{ "error": "invalid_request" }` (decisão, ver D1/D2).
   5. Service role indisponível → **503**. Erro do Supabase → **500** `{ "error": "internal_error" }` (log só de `error.code`).
   6. **200** `{ items, nextCursor }`. Todas as respostas, inclusive as de erro, levam `Cache-Control: no-store`.
2. **Assinatura** (`src/lib/security/signed-request.ts`, puro, sem `server-only` para ser testável):
   - `parseSignatureHeader("t=<unix>,v1=<hex>")`: `t` só dígitos (até 12) e `v1` só `[0-9a-f]{64}`. Qualquer outra coisa é inválida.
   - Mensagem canônica: `` `${t}.GET.${pathname}${search}` ``, com `pathname` e `search` de `new URL(request.url)`. `search` **inclui o `?`** inicial e é string vazia quando não há query (ver D3).
   - `|now - t| ≤ 300` (tolerância simétrica). A checagem de tempo roda antes do HMAC, mas o resultado é sempre o mesmo 401.
   - Comparação: `timingSafeEqual(Buffer.from(expectedHex, "hex"), Buffer.from(v1, "hex"))`, só depois de garantir 32 bytes nos dois lados. Retorna `boolean`, sem expor o motivo.
   - Exporta também `signCatalogRequest(secret, pathnameAndSearch, unixSeconds)`, usado nos testes e no exemplo Node da doc.
3. **Cursor opaco**: `base64url(JSON.stringify({ v: 1, u: "<updated_at exato do banco>", i: "<id>" }))`.
   - Decodificação: base64url válido, até 512 bytes, JSON objeto com `v === 1`. `u` casa com `^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$`. `i` é string não vazia de até 200 caracteres, sem `"`, `\`, `,`, `(`, `)` nem caracteres de controle. Se falhar → 400.
   - Os valores vão no `or` **entre aspas duplas** (`updated_at.gt."<u>"`), o que protege `+`, `:` e `.` dentro da gramática do PostgREST. Como os caracteres perigosos são rejeitados, não há injeção de filtro.
4. **Consulta** (service role, colunas explícitas):
   `id, sku, status, deleted_at, updated_at, name, short_description, brand_id, category_id, subcategory_id, sale_mode, moq, prices, enabled_countries, availability, stock_status, stock_quantity, unlimited_stock, color_variants, tags, images`
   Sem cursor: `order(updated_at asc).order(id asc).limit(limit + 1)`. Com cursor: a mesma consulta mais `.gte("updated_at", u).or(\`updated_at.gt."${u}",and(updated_at.eq."${u}",id.gt."${i}")\`)`. Sem filtro de `status` nem de `deleted_at`.
   Busca `limit + 1` linhas: se vierem mais que `limit`, corta para `limit` e gera `nextCursor` a partir da **última linha devolvida**. Caso contrário, `nextCursor: null`.
5. **`limit`**: ausente → 100. Inteiro decimal 1..200 → usado. Qualquer outro valor (`0`, `201`, `abc`, `1.5`, repetido) → 400 (D1).
6. **Mapeamento do item** (`src/lib/cms/server/products/catalog-export.server.ts`):

   | Campo | Origem | Regra |
   |---|---|---|
   | `id` | `id` | string |
   | `sku` | `sku` | string |
   | `status` | `status` | string crua (`draft`/`published`/`archived`), default `"draft"` como em `rowToProduct` |
   | `deletedAt` | `deleted_at` | string exata do banco ou `null` |
   | `updatedAt` | `updated_at` | string exata do banco (nunca via `Date`) |
   | `name` | `name` | `{ en, "pt-BR", es, "zh-CN" }` via `parseObject` com default `""` (igual a `rowToProduct`) |
   | `shortDescription` | `short_description` | idem |
   | `brandId` | `brand_id` | `brand_id` não vazio → string legada. `''`/null → `null` (D5) |
   | `categoryId` / `subcategoryId` | `category_id` / `subcategory_id` | string |
   | `saleMode` | `sale_mode` | `"quote"` se `=== "quote"`, senão `"stock"` |
   | `moq` | `moq` | inteiro ≥ 1 (mesma regra de `rowToProduct`) |
   | `prices` | `prices` | `parseObject` → `{ [moeda]: number }` |
   | `enabledCountries` | `enabled_countries` | `parseObject` → `{ [país]: boolean }` |
   | `availability` | `availability` | `parseObject` → `{ [chave]: boolean }` |
   | `stockStatus` | `stock_status` | default `"in_stock"` |
   | `stockQuantity` | `stock_quantity` | `number \| null` |
   | `unlimitedStock` | `unlimited_stock` | default `true` |
   | `colorVariants` | `color_variants` | `normalizeColorVariants(...)` → `[{ id, name }]`, com `name` = `nameI18n` (objeto com as 4 locales, mesmo formato de `name`). Ordem de `sortOrder`. **Sem** a cor base `__default__` (D7) |
   | `tags` | `tags` | `parseArray<string>` |
   | `imageUrl` | `images` | primeira string não vazia de `images` (= `images[0]` na prática, a imagem principal da cor base). Caminho relativo → absoluto com a origem da requisição (`new URL(path, request.url).href`). Sem imagem → `null` (D8) |

   Fora do item (contrato): `description`, `seo`, `documents`, `boost`, `specs`, `related_product_ids`, `image_color_ids`, `default_color*`, `featured_color_id`, `application`/`cultures`/`certifications`/`country_of_origin`, `purge_at`, `created_at` e qualquer dado de auditoria/histórico.
7. **Rate limit**: novo `checkInMemoryRateLimit(key, { max, windowMs })` em `src/lib/security/rate-limit.ts` (janela fixa num `Map` por instância, com limpeza de chaves expiradas). Aplicado **depois** da assinatura válida, com chave `crm-catalog` (o chamador é um só), em 120 req/min. Também aplicado **antes** da verificação, por IP (`src/lib/security/client-ip.ts`), em 60 req/min de 401, para frear brute force. É por instância e não global (limitação aceita, ver Riscos). Recomendação adicional: regra de WAF no Vercel para `/api/integrations/*`.
8. **Env**: `CRM_CATALOG_SECRET` (server-only, mínimo de 32 caracteres, **diferente** de `INBOUND_LEADS_SECRET`). Se for igual a `INBOUND_LEADS_SECRET`, a rota trata como não configurada (503) e loga um aviso sem o valor.

## Tarefas
| # | Tarefa | Agente | Arquivos | parallel |
|---|--------|--------|----------|----------|
| 1 | Migração do índice ASC: `create index if not exists cms_products_updated_at_id_asc_idx on public.cms_products (updated_at, id);` (idempotente, `begin; set local lock_timeout = '5s'; ... commit;`, comentário explicando por que o índice `desc` existente não serve). **Não** criar trigger (já existe), mas registrar no comentário que `trg_touch_cms_products_updated_at` cobre todos os caminhos. | builder-admin | `supabase/migrations/20261201_cms_products_updated_at_id_asc_idx.sql` (novo) | yes |
| 2 | Helper de assinatura HMAC (`parseSignatureHeader`, `verifyCatalogSignature({ header, secret, pathname, search, nowSeconds })`, `signCatalogRequest`), puro, com `node:crypto` e comparação em tempo constante. | builder-admin | `src/lib/security/signed-request.ts` (novo) | yes |
| 3 | Rate limit em memória `checkInMemoryRateLimit` (export novo, sem mexer nas funções existentes). | builder-admin | `src/lib/security/rate-limit.ts` | yes |
| 4 | Módulo do export: `encodeCursor`/`decodeCursor`, `parseLimit`, `CATALOG_EXPORT_COLUMNS`, `rowToCatalogItem(row, origin)` e `fetchCatalogPage(client, { cursor, limit })` (consulta da decisão 4, com retry de `sale_mode` via `disableMissingOptionalColumn`/`withoutDisabledColumns`). Só importa helpers puros de `row.server.ts` e `@/lib/shop/color-variants`, sem alterá-los. | builder-admin | `src/lib/cms/server/products/catalog-export.server.ts` (novo) | yes |
| 5 | Rota `GET` com a ordem de checagens da decisão 1, `dynamic = "force-dynamic"`, `maxDuration` 30, `Cache-Control: no-store` em todas as respostas e cliente `createServiceClient()`. Só `GET` é exportado (o Next responde 405 aos outros métodos). | builder-admin | `src/app/api/integrations/crm/products/route.ts` (novo) | no (depende de 2, 3, 4) |
| 6 | `.env.example`: adicionar o bloco `CRM_CATALOG_SECRET=` com comentário (server-only, ≥ 32 caracteres, diferente de `INBOUND_LEADS_SECRET`, vazio = rota 503). **Só acrescentar no fim**, sem tocar nas linhas da Fase 2 (arquivo com mudanças não commitadas). | builder-admin | `.env.example` | yes |
| 7 | Documentação: contrato completo, códigos de erro (incluindo as decisões 400/429), formato do cursor como opaco, semântica de sync completa/incremental (D4, D9, D10), exemplo assinado em Node (`node:crypto` + `fetch`, paginando até `nextCursor === null`) e em shell (`openssl dgst -sha256 -hmac` + `curl`), com o aviso de que a query assinada tem que ser **byte a byte** a que é enviada. | builder-admin | `docs/CRM-CATALOG-API.md` (novo) | yes |
| 8 | Testes Vitest (ver critérios): assinatura, cursor/limit, paginação com empates, inclusão de rascunhos e excluídos, mapeamento e códigos da rota. Mock de Supabase encadeável que aplica de fato `gte`/`or`/`order`/`limit` sobre linhas em memória (parser mínimo do `or` usado), no padrão de `src/lib/cms/server/products/__tests__/read-stability.test.ts`. | builder-admin | `src/lib/security/__tests__/signed-request.test.ts`, `src/lib/cms/server/products/__tests__/catalog-export.test.ts`, `src/app/api/integrations/crm/products/__tests__/route.test.ts` (novos) | no (depois de 2–5) |

**Dono da área nova.** `src/app/api/integrations/**` não está no Project map. Proposta: **builder-admin**, porque lê dados do CMS (`cms_products`) e a lógica fica em `src/lib/cms/**`. Sugiro acrescentar ao AGENTS.md a linha `src/app/api/integrations/**` → builder-admin (fica a cargo do orquestrador e do usuário, este plano não edita o AGENTS.md). `src/lib/security/**` e `supabase/**` são da área "Database / security" e disparam o **security-reviewer**. `docs/` não tem dono, e foi atribuído a builder-admin.

**Arquivos da Fase 2 (não commitados), intocados**: `src/lib/crm/**`, `src/app/api/cron/crm-sync/**`, `src/app/api/cms/forms/**`, `src/app/api/shop/rfq/**`, `supabase/migrations/20261130_cms_form_crm_sync.sql`, `scripts/backfill-crm.mjs`, `vercel.json`, `package.json` e `plans/crm-lead-forwarding.md`. A única sobreposição é `.env.example` (tarefa 6, só acréscimo no fim). Recomendo commitar a Fase 2 antes de começar, para o diff da Fase 3 sair limpo para o reviewer.

**Arquivos compartilhados (regra 7)**: nenhum dos grandes. `row.server.ts` e `color-variants.ts` são só **importados**, não editados.

## i18n
Novas/alteradas em `messages/en/` (`namespace.path`): nenhuma. A rota é máquina-a-máquina e devolve códigos de erro fixos em inglês.

## Critérios de aceite
- [x] Sem `CRM_CATALOG_SECRET` (ou com < 32 caracteres, ou igual a `INBOUND_LEADS_SECRET`) → 503, e nenhuma consulta ao Supabase é feita (o mock de `createServiceClient` não é chamado).
- [x] Assinatura válida (t = agora, HMAC de `t + ".GET." + pathname + search`) → 200, `Cache-Control: no-store`, corpo `{ items: [...], nextCursor }`.
- [x] t com 301 s no passado ou no futuro → 401. t com 299 s → 200.
- [x] v1 errado, v1 com tamanho diferente de 64 hex, header ausente, header malformado (`v1` antes de `t`, campos extras inválidos, `t` não numérico), assinatura feita sobre outra query (`limit=10` assinado e `limit=11` enviado) ou sobre outro método/path → 401 com corpo idêntico `{"error":"unauthorized"}` em todos os casos.
- [x] Assinatura inválida + cursor inválido → 401, não 400 (a autenticação vem antes da validação).
- [x] O helper usa `timingSafeEqual` (teste espiona ou verifica que buffers de tamanhos diferentes não lançam e retornam `false`).
- [x] `limit` ausente → 100 itens no máximo. `limit=1` e `limit=200` aceitos. `0`, `201`, `-1`, `abc`, `1.5` → 400.
- [x] Cursor não-base64url, JSON inválido, `v ≠ 1`, `u` fora do regex, `i` com `"`, `,` ou `)` → 400.
- [x] Paginação com empates: 250 linhas, 120 delas com o **mesmo** `updated_at` com microssegundos (`...:00.123456+00:00`) e mais um grupo no mesmo milissegundo, mas em microssegundos diferentes (`.123400` e `.123456`). Percorrendo com `limit` 1, 7, 100 e 200, o conjunto de ids devolvidos é exatamente igual ao total, **sem duplicatas e sem faltas**, e na ordem `(updated_at, id)` ASC.
- [x] O `u` do cursor gerado é byte a byte igual ao `updated_at` da última linha (o teste decodifica o cursor e compara as strings).
- [x] Ao alterar `updated_at` de uma linha já lida entre duas páginas (simulando uma edição), ela reaparece numa página posterior. Linhas não alteradas não se repetem.
- [x] Rascunhos (`status: draft`), arquivados e linhas com `deleted_at` preenchido aparecem no export. A consulta não chama `.eq("status")` nem `.is("deleted_at")`.
- [x] Mapeamento: o item tem **exatamente** as chaves do contrato. Nenhuma chave `description`, `seo`, `documents`, `boost` ou `purgeAt`. `brandId` é `null` para `brand_id = ''` e a string legada caso contrário. `imageUrl` é absoluta para `/assets/x.webp` e mantém URLs `https://...` intactas, e vira `null` com `images = []`. `colorVariants` é `[{ id, name: { en, "pt-BR", es, "zh-CN" } }]`, na ordem de `sortOrder`.
- [x] Última página → `nextCursor: null`. Página cheia seguida de nada → a próxima chamada devolve `items: []` e `nextCursor: null` (não pode acontecer com `limit + 1`, mas o teste cobre o cursor apontando para o fim).
- [x] Rate limit: a 121ª chamada autenticada no mesmo minuto → 429 com `Retry-After`.
- [x] Erro do Supabase → 500 `{"error":"internal_error"}`, sem mensagem do banco no corpo.
- [ ] A migração é idempotente (`if not exists`) e não altera triggers nem índices existentes. `explain` documentado no comentário mostrando `Index Scan using cms_products_updated_at_id_asc_idx` (verificação manual no staging).
- [x] `.env.example` contém `CRM_CATALOG_SECRET=` sem prefixo `NEXT_PUBLIC_`. As linhas da Fase 2 não mudaram.
- [ ] `docs/CRM-CATALOG-API.md`: os exemplos Node e openssl/curl, rodados contra `npm run dev` com um segredo de teste, retornam 200 (verificação manual do reviewer).
- [ ] `npm run lint && npm run i18n:check && npm test && npm run build` passam.


**Verificações manuais pendentes (staging):** `limit=1` percorrendo empates reais de `updated_at`; `explain` mostrando `Index Scan using cms_products_updated_at_id_asc_idx`; exemplos Node e curl da doc contra `npm run dev`; `npm run build`.

## Divergências (Contrato B × código; não adaptadas, decidir com o lado do CRM)
- **D1. `limit` inválido.** O contrato diz "1..200, default 100", mas não diz o que fazer fora da faixa. Decisão proposta: **400** (falha explícita). Alternativa: clamp silencioso. O CRM precisa saber.
- **D2. Cursor inválido.** O contrato não define. Decisão proposta: **400** `{"error":"invalid_request"}`. Alternativa: tratar como "do início", que é perigoso porque mascara um bug do cliente como resync completo.
- **D3. Canonicalização de `search`.** O contrato diz `pathname + search`. Assumimos o `URL.search` do WHATWG: **com** `?` inicial, string vazia sem query, sem reordenar nem re-codificar os parâmetros. Se o CRM assinar sem o `?` ou com a query normalizada, a assinatura falha. O cursor é base64url (`[A-Za-z0-9_-]`), então não sofre re-encoding. Confirmar com o lado do CRM.
- **D4. Hard delete e purga.** O contrato diz "inclui ALL products, … deleted_at set". Mas `softDeleteProduct` define `purge_at = deleted_at + 24 h`, a purga (`reads.server.ts:361`) **apaga a linha**, e `hardDeleteProduct` apaga na hora. Uma linha apagada fisicamente **não pode** aparecer no export. Se o CRM não sincronizar dentro de 24 h, ou se houver hard delete, o produto some sem `deletedAt`. Mitigação do lado do CRM: um resync completo periódico (sem cursor), marcando como removidos os ids ausentes. Mudar isso (tombstones) exigiria uma tabela nova e está fora do contrato.
- **D5. `brandId`.** Marcas foram removidas da UI, mas a coluna `brand_id` existe (`not null default ''`). Produtos antigos trazem o **id legado** (possivelmente de uma marca que não existe mais no CMS). Os novos trazem `''`, que exportamos como `null`. O CRM não deve tratar `brandId` como chave confiável.
- **D6. Rate limit "reutilizando o helper existente".** Os helpers de `rate-limit.ts` contam linhas de `cms_form_submissions`/`cms_job_applications` por e-mail/ipHash e não servem para uma rota de leitura. Plano: novo export em memória no mesmo arquivo. Ele é por instância serverless (não global), e um limite global exigiria tabela/contador (migração) ou WAF do Vercel.
- **D7. `colorVariants.name`.** O contrato diz "colorVariants (id and name)" sem dizer o formato. O dado tem `name` (string, fallback em inglês) e `nameI18n` (4 locales). Decisão proposta: `name` = objeto por locale (consistente com `name`/`shortDescription` do item). A **cor base** (`__default__`, sintetizada de `default_color_name`) não faz parte de `color_variants` e não é exportada. Confirmar as duas coisas.
- **D8. `imageUrl`.** O contrato diz "main image". Usamos a primeira entrada não vazia de `images` (imagem principal da cor base), e **não** a imagem da cor em destaque (`featuredColorId`), que pode ser a que a vitrine mostra. Caminhos relativos viram absolutos com a origem da requisição. Sem imagem → `null` (a vitrine usaria um fallback genérico, que não exportamos).
- **D9. Retomada incremental com `nextCursor: null`.** Na última página o CRM recebe `null` e não tem como montar um cursor (ele é opaco) para continuar depois. Com o contrato como está, o CRM deve guardar o **último cursor não nulo** recebido e recomeçar dele na próxima execução, relendo a última página (upsert idempotente). Se houver uma página só, a leitura é completa sempre. Isso funciona, mas a semântica é pouco óbvia e precisa estar na doc.
- **D10. `updated_at` não é ordem de commit.** `now()` é o início da transação. Uma transação longa que começa antes de outra e faz commit depois grava um `updated_at` **menor** que linhas já entregues. Um consumidor incremental que já passou daquele ponto **perde** essa alteração. Na prática o risco é baixo (writes do admin são transações curtas), mas é real para SQL editor/scripts. Mitigação no CRM: ao retomar, voltar alguns minutos (o CRM não consegue gerar um cursor arbitrário, então na prática a mitigação é D9 + o resync completo periódico de D4). Uma alternativa no site (`clock_timestamp()` no trigger ou um `bigserial` de versão) muda a semântica e fica fora do contrato.

## Riscos / notas
- **security-reviewer obrigatório**: a rota é uma nova API pública (`src/app/api/**`) que usa **service role** e lê dados não publicados (rascunhos, excluídos, preços, estoque). Também há novo segredo em `.env.example`, helper em `src/lib/security` e migração em `supabase/`. Pontos a revisar: tempo constante, janela de 300 s (permite replay dentro da janela, o que é aceitável para um GET idempotente e sem efeitos colaterais), nenhum detalhe nos 401, nenhuma mensagem de erro do banco no corpo e o select restrito às colunas do contrato.
- **Service role**: o cliente é criado só dentro do handler, depois da assinatura válida. Nada de `NEXT_PUBLIC_`. O módulo `catalog-export.server.ts` tem `import "server-only"`.
- **RLS continua ligada**. A rota contorna a RLS via service role por desenho (o contrato exige rascunhos e excluídos). Nenhuma policy é alterada.
- **Injeção no filtro PostgREST**: mitigada pela validação estrita do cursor e pelas aspas. Se algum id real de produto tiver `"`, `,`, `(` ou `)`, a paginação a partir dele falharia com 400. A geração de ids do admin não produz esses caracteres, mas o teste deve cobrir um id com `-`, `_`, `.` e `:`.
- **Rate limit por instância**: com várias instâncias, o limite efetivo é N × 120/min. Para um único chamador autenticado isso basta. O WAF do Vercel é a recomendação para um limite global.
- **Migração**: o índice novo é pequeno e criado sem `concurrently` (tabela pequena, `lock_timeout` 5 s). Aplicar antes do deploy da rota (sem o índice a rota funciona, só com sort). Entra na lista de SQL pendente de produção junto com a `20261130_cms_form_crm_sync.sql` da Fase 2. Env nova para produção: `CRM_CATALOG_SECRET`.
- **Ordenação de `id` (text)**: a mesma collation vale em `ORDER BY` e em `id.gt`, então o keyset é consistente no banco. O mock dos testes compara com `<` de JS, o que basta para ids ASCII.
- **Tamanho da resposta**: 200 itens sem `description` ficam bem abaixo de 1 MB, e `maxDuration` 30 s é suficiente.
- **Sem nova dependência.**
