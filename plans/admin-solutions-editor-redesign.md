# Redesign do editor de Soluções (admin › Website › Solutions)

- status: done (task 1); task 2 (i18n) pending
- requested: 2026-12-02 · by: Patrick (via orquestrador) — "tá difícil navegar nessa página"

## Goal
Tornar `/admin/website/solutions` fácil de navegar sem mudar o modelo (`SolutionsPageSettings`), a API (`GET /api/cms/solutions?forEdit=1`, `PUT /api/cms/solutions`), o fluxo de aprovação (`PendingChangeBanner`, `withoutApprovalMeta`) nem permissões (`Can module="website" action="edit"`). Todas as capacidades atuais ficam: hero, 4 filtros de cultura (rótulo, título do setor, descrição, desafios ≤ 8, cases em destaque ≤ 4, filtros do shop), banners de etapa (título, imagem, tags, filtros do shop, adicionar/remover), CTA, 4 idiomas.

## Problemas atuais (diagnóstico)
1. **Página única e longa**: hero + 4 filtros (cada um com ~6 blocos, incluindo ~30 checkboxes de filtros do shop) + 7 banners + CTA empilhados em uma coluna; sem busca, sem índice, sem recolher.
2. **Idioma global**: um só seletor no topo troca o idioma de tudo; nada indica quais idiomas estão vazios.
3. **Filtros identificados só pelo `id`** (`all`, `flowers`…), sem rótulo legível nem contagem (desafios, cases) nem avisos.
4. **Salvar**: botão sempre igual; `EditorGuard dirty` fixo em `true` (barra de "alterações pendentes" aparece sempre, até sem edição); sem "Descartar".
5. **Remover banner** sem confirmação; rótulos sem `htmlFor`; texto "Preview (banner only)" hard-coded em inglês.

## Layout escolhido — master–detail (mesmo padrão do editor do mapa)
- **Cabeçalho**: título + descrição, estado ("Alterações não salvas"/"Tudo salvo") e botão Salvar.
- **Esquerda (300px, sticky)**: busca (qualquer idioma ou id) + lista em 3 grupos na ordem em que o visitante vê: **Página** (Hero, CTA) · **Filtros de cultura** (rótulo EN, badges: nº desafios, nº cases ou "sem cases", ícone de aviso com problemas, ponto laranja = alterado) · **Banners de etapa** (título EN, badges, aviso) + "Adicionar banner" no rodapé.
- **Direita**: o item selecionado, em cartões recolhíveis (`<details>`):
  - Filtro: **Textos** (abas de idioma com ponto nos idiomas incompletos → rótulo do chip, título do setor, descrição [oculta para "all"]) · **Desafios (N/8)** (lista com subir/descer/remover, adicionar) · **Cases em destaque (N/4)** (campo existente) · **Filtros do shop** (recolhido por padrão).
  - Banner: **Textos** (título, tags por linha) · **Imagens** (imagem padrão + por cultura, como o site usa `resolveBannerImage`) · **Filtros do shop** · pré-visualização do link · **Remover** (confirmação).
  - Hero/CTA: campos com abas de idioma.
- **Barra inferior** (`EditorGuard`): só quando há alterações; Descartar (confirmação) + Salvar; `beforeunload`.
- **Avisos não bloqueantes** (lista e badge): filtro sem cases em destaque, sem desafios, traduções faltando; banner sem imagem, sem título EN, sem tags. Salvar continua igual (o servidor normaliza).

## Tasks
| # | Task | Agent | Files | parallel |
|---|------|-------|-------|----------|
| 1 | Novo `SolutionsEditor.tsx` (master–detail) + `page.tsx` só com load/save/permissões; chaves novas em `messages/en/admin.json` | builder-admin | `src/app/admin/(dashboard)/website/solutions/page.tsx`, `src/components/admin/solutions/SolutionsEditor.tsx`, `src/components/admin/solutions/FeaturedCaseStudiesField.tsx`, `messages/en/admin.json` | no |
| 2 | Espelhar chaves para pt-BR, es, zh-CN | i18n | `messages/{pt-BR,es,zh-CN}/admin.json` | no (depois de 1) |

## i18n
Novas chaves em `admin.website.solutions.*`: `editor.pageGroup`, `editor.cropsGroup`, `editor.bannersGroup`, `editor.search`, `editor.noMatches`, `editor.challengesCount`, `editor.featuredCount`, `editor.noFeatured`, `editor.sectionTexts`, `editor.sectionChallenges`, `editor.sectionFeatured`, `editor.sectionShop`, `editor.sectionImages`, `editor.notShownForAll`, `editor.moveUp`, `editor.moveDown`, `editor.defaultImage`, `editor.cropImage`, `editor.cropImageHint`, `editor.linkPreview`, `editor.removeBannerTitle`, `editor.removeBannerBody`, `editor.discardTitle`, `editor.discardBody`, `editor.untranslated`, `editor.issuesTitle`, `editor.issues.{noFeatured,noChallenges,untranslated,noImage,noTitle,noTags}`, `editor.selectHint`. Reutilizadas: `admin.common.*` (`search`, `discard`, `unsavedChanges`, `allChangesSaved`, `cancel`, `remove`, `title`, `description`, `language`).

## Acceptance criteria
- [ ] Mesmo payload no `PUT /api/cms/solutions` para as mesmas edições; nenhuma mudança em `src/lib/cms/**` nem em `src/app/api/**`.
- [ ] Barra de alterações só aparece após editar; Descartar restaura o último estado salvo.
- [ ] Remover banner pede confirmação.
- [ ] Teclado: lista, abas de idioma (setas), `<details>`, campos com `label htmlFor`; responsivo abaixo de `lg`.
- [ ] Só tokens `oboya-*`/semânticos; sem dependências novas.
- [ ] tsc + lint + test passam; i18n:check após task 2.

## Risks / notes
- Imagens por cultura (`cropImages`) já existem no modelo e no site, mas não eram editáveis; passam a ser (campo opcional, vazio = usa a imagem padrão).
- `ShopFilterTargetFields` usa ids fixos (`shop-q`, `shop-category`); no novo layout só um alvo é renderizado por vez, então não há colisão.
