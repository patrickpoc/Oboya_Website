# Produto: multicategoria, swatch de variação, editor de descrição, relacionados, vídeo e bulk

status: done (978dea2 on main, 2026-12-04) · requested: 2026-12-04 · by: Patrick

## Context

Hoje entram seis melhorias no marketplace, divididas em fases e feitas em paralelo onde os arquivos não se cruzam. O que existe hoje:

- **Categoria:** cada produto tem exatamente uma categoria e uma subcategoria (`category_id` e `subcategory_id` são colunas `text not null`). Mais de 20 lugares do código assumem isso.
- **Swatch:** a cor vem de `colorVariants[].color` (hex) e é desenhada em `ColorSwatchGroup.tsx`. Não existe a opção de mostrar texto no lugar da cor.
- **Descrição:**
  - a descrição longa usa `ProductRichTextEditor.tsx`, sem limite de altura nem redimensionamento de imagem;
  - a curta é um campo de texto simples;
  - não existe lightbox.
- **Relacionados:** `relatedProductIds` já existe (coluna `related_product_ids`, seção no fim de `ProductDetailView.tsx:228`). Mas não há edição no admin, e o site mostra no máximo 3 itens numa lista, não num carrossel.
- **Vídeo:** não existe em produto.
- **Bulk import e bulk update:**
  - **Planilhas:** são geradas no navegador (SheetJS), em `bulk-import/parse-spreadsheet.ts` e `bulk-update/spreadsheet.ts`.
  - **Import:** já tem nome, descrição curta e descrição longa nas 4 línguas.
  - **Update:** não tem esses textos.

## Fases

| Fase | O que | Agente | Arquivos principais | Paralelo |
|---|---|---|---|---|
| **0** | **Migration única** `20261204_cms_products_multi_taxonomy_media.sql`: `category_ids text[]` e `subcategory_ids text[]` (backfill a partir das colunas atuais, índices GIN), `videos jsonb default '[]'` e `related_filters jsonb` (null = automático). As colunas antigas ficam como "principal", para não quebrar leitores. Na mesma fase, os tipos (`ShopProduct` e `CmsProduct`) e o mapeamento linha↔produto (`row.server.ts`, `writes.server.ts`, `reads.server.ts`). | builder-admin | `supabase/migrations/`, `src/lib/shop/types.ts`, `src/lib/cms/server/products/*` | não (base para tudo) |
| **1A** | **Multicategoria no site:** os filtros passam a usar `includes` nas listas (`src/lib/shop/filters.ts:44-49`); rótulo da categoria principal no card, na página do produto e no drawer; upsell do checkout; exportação para o CRM (envia as listas e mantém o campo único). | builder-shop | `src/lib/shop/filters.ts`, `ProductCard`, `ProductDetailView`, `ProductDrawer`, `CheckoutUpsell`, `catalog-export.server.ts` | sim |
| **1B** | **Multicategoria no admin:** `ProductTaxonomyCard` vira um seletor múltiplo com busca (combobox e chips mostrando o que está selecionado, subcategorias agrupadas pela categoria). A primeira escolhida é a principal. Inclui a contagem de uso e a remoção na taxonomia (`filters/usage`, `taxonomy-removal.ts`), considerando listas. | builder-admin | `ProductTaxonomyCard.tsx`, `api/cms/marketplace/filters/**`, `taxonomy-removal.ts` | sim |
| **1C** | **Swatch cor ou variação:** cada variante ganha `swatchType: "color" \| "label"` e `swatchLabel` (até 2 caracteres, por exemplo P, M, GG). No admin (`ProductColorVariantsCard`), um seletor "Cor / Variação" por produto. No site, `ColorSwatchGroup` e `ProductColorThumbnailPicker` desenham a bolinha do mesmo tamanho, sem fundo, só com borda e o texto centralizado. Fica salvo no jsonb de variantes, sem migration. | builder-shop (site) depois builder-admin (card) | `color-variants.ts`, `ColorSwatchGroup.tsx`, `ProductColorVariantsCard.tsx` | sim |
| **1D** | **Editor de descrição:** caixas com altura máxima e rolagem interna (`max-h-[480px] overflow-y-auto`, barra de ferramentas fixa). Imagem redimensionável pela borda, reaproveitando o `ResizableImage` de `RichTextEditor.tsx`, extraído para um módulo comum. No site, clicar na imagem da descrição abre um lightbox (`ui/dialog.tsx`) que fecha com X, Esc ou clique fora. | builder-admin (editor) e builder-site (lightbox em `ProductDescriptionContent`) | `ProductRichTextEditor.tsx`, `ProductDescriptionContent.tsx`, novo `ui/image-lightbox.tsx` | sim |
| **1E** | **Mapa (About):**<br>• bandeiras menores, com um tamanho configurável no editor do mapa, para que todas caibam dentro do mapa;<br>• o mesmo país pode ter várias bandeiras, cada uma com posição e escritórios próprios. O seletor de país deixa de bloquear países que já estão no mapa e passa a mostrar quantas bandeiras cada um já tem. | builder-site (`GlobalPresence`) e builder-admin (`MapLocationEditor`, um agente por vez) | `src/components/sections/GlobalPresence*`, `src/lib/map-locations.ts`, `MapLocationEditor.tsx` | sim |
| **2A** | **Vídeos no produto:** no admin, um card "Vídeos" com upload pela biblioteca de mídia ou link do YouTube/Vimeo, mais título e capa. No site, o vídeo entra na galeria como item com ícone de play: arquivo vira `<video controls>` e link vira um embed `youtube-nocookie` ou `player.vimeo` (os domínios entram no CSP). | builder-admin e builder-shop | novo `ProductVideosCard.tsx`, `ProductGallery.tsx`, `next.config` CSP | sim, depois da fase 0 |
| **2B** | **Relacionados (desenho com Fable 5.1, médio):**<br>**1ª prioridade:** os SKUs escolhidos à mão, num seletor com foto, nome, SKU, categoria e status, reaproveitando `ProductSearchAutocomplete`, generalizado. Dá para reordenar arrastando.<br>**2ª prioridade:** automático pelos filtros. Por padrão, mesma subcategoria, depois mesma categoria, ordenado por boost e por preço.<br>**Ajuste por SKU:** o `related_filters` do produto permite escolher outras categorias, subcategorias e opções de filtro, ou desligar o automático, com uma prévia ao vivo dos itens que vão aparecer.<br>**No site:** um carrossel com `useHorizontalCarousel`, até 12 itens, usando o `ProductCard`. | Fable 5.1, médio (desenho da interface de filtros e implementação) | novo `src/lib/shop/related-products.ts` com testes, `ProductRelatedCard.tsx`, `RelatedProducts.tsx` | sim, depois da 1A |
| **3** | **Bulk:**<br>**Update:** passa a editar nome, descrição curta e descrição longa nas 4 línguas, além de categorias e subcategorias múltiplas (células separadas por `;`).<br>**Import:** passa a aceitar categorias e subcategorias múltiplas.<br>**Sugestões incluídas:**<br>• colunas `related_skus` (separados por `;`) e `video_urls`;<br>• `swatch_type` e `swatch_label` por variante;<br>• ao validar, avisar sobre HTML inválido na descrição longa.<br>**Ao final:** atualizar os dois modelos de planilha (o gerado no navegador e o exemplo). | builder-admin | `src/lib/cms/bulk-import/**`, `src/lib/cms/bulk-update/**`, `BulkProductTable.tsx` (um agente por vez) | não (depois da 1B, 1C, 2A e 2B) |
| **4** | **Traduções** (i18n), **revisão** (reviewer e security-reviewer, porque há migration e rotas de API) e a checagem final (lint, i18n, testes, build e e2e). | i18n, reviewer, security-reviewer | `messages/*` | — |

**Ordem para hoje:**
1. Fase 0.
2. 1A, 1B, 1C e 1D em paralelo.
3. 2A e 2B em paralelo.
4. Fase 3.
5. Fase 4.

## Decisões de desenho

- **Compatibilidade:** `categoryId` e `subcategoryId` continuam existindo como "principal", igual a `categoryIds[0]`. A escrita mantém os dois sincronizados, então Solutions, URL e CRM continuam funcionando.
- **Filtro da loja:** um produto aparece em qualquer categoria ou subcategoria das suas listas.
- **Seleção no admin:** um combobox com busca que não diferencia acentos nem maiúsculas (por exemplo, "vaso" encontra "Vasos"), com chips removíveis. Escolher uma subcategoria adiciona a categoria dela automaticamente.
- **Rótulo do swatch:** no máximo 2 caracteres e fonte que cabe na bolinha, sem mudar o tamanho dela.
- **Vídeos:** só arquivos da biblioteca de mídia ou links de YouTube/Vimeo validados, sem HTML livre.
- **Relacionados:** a regra fica numa função pura testada (manual, depois automático, sem duplicar, sem o próprio produto e só produtos publicados).

## Verificação

- **Testes Vitest:**
  - filtros com listas;
  - regra de relacionados;
  - backfill e mapeamento de linhas;
  - leitura e escrita de planilha com os novos campos;
  - validação de vídeo;
  - swatch de rótulo.
- **Checagem final:** `npm run lint && npm run i18n:check && npm test && npm run build && npm run test:e2e`.
- **No localhost:**
  - produto com 2 categorias aparece nas duas no filtro;
  - swatch "M" sem fundo;
  - imagem na descrição redimensionada e lightbox abrindo;
  - carrossel de relacionados primeiro com os manuais, depois com o automático;
  - vídeo tocando na galeria;
  - planilha de bulk update alterando nome e descrições nas 4 línguas.
- **Produção:** entrego a SQL da fase 0 para você rodar antes do merge.

## Riscos

- **Multicategoria:** é a mudança mais ampla. Ela fica isolada nas fases 0 e 1A/1B, e a compatibilidade com o campo principal evita quebrar o CRM e Solutions.
- **Arquivos compartilhados** (`BulkProductTable.tsx`, `messages/en/admin.json`): um agente por vez.
- **Embed de vídeo:** exige liberar os domínios no CSP.
