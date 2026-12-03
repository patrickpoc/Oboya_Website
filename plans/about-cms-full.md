# About Us: tudo editável no CMS

- status: in-progress
- requested: 2026-12-01 · by: Patrick

## Goal
Tornar editável no admin (About > Other Sections) tudo o que aparece ou pode aparecer na página About. Mesmo documento `about-page`; documentos antigos recebem os novos campos por default (valores atuais de `messages/*` e imagens hard-coded), então o site não muda até alguém editar.

## Auditoria
| Item | Antes | Agora |
|------|-------|-------|
| Título/intro do hero, meta | no modelo, sem editor | editor (hero.eyebrow/title/body, meta) |
| Imagem institucional | modelo, sem editor | editor |
| Callout (segmentos, cor, quebra, texto) | modelo, sem editor | editor com lista |
| Culture (título, cards, imagem, lado, CTA) | modelo, sem editor | editor com lista; novo `culture.fallbackImage` (era `/assets/about/institutional.png` fixo) |
| CTA padrão "Learn more" e link `/solutions` | fixo no componente | `labels.cultureCtaLabel/cultureCtaHref` |
| "Our Purpose" (título acima de Mission) | `messages aboutPage.purpose.eyebrow` | `mission.eyebrow` (4 idiomas) |
| Mission/Vision (eyebrow, título, texto, imagens) | modelo, sem editor | editor com lista de imagens |
| Numbers pendente "XX" e aria "data pending" | fixo em NumbersGrid | `labels.impactPendingValue/impactPendingAria` |
| Ordem dos blocos / toggle do mapa Global Presence | ordem fixa no JSX | `sectionOrder` + `sections.presence` |
| Hero toggle | existe, página ignora | wire pendente (builder-site) |
| Timeline, People, Honors | no modelo, componentes sem uso na página | editores (marcados "não exibido") |
| Impact (stats) e Values | editores existentes | sem mudança |
| Título do mapa | `homepage.globalPresence.title` | fora de escopo (editor da Home) |

## Tasks
| # | Task | Agent | Files | parallel |
|---|------|-------|-------|----------|
| 1 | Modelo, defaults, normalize, sanitize, ordem, reader, testes, editores | builder-admin | `src/lib/cms/repositories/about-page/**`, `src/lib/cms/readers/index.ts`, `src/components/admin/about/**`, `src/app/admin/(dashboard)/website/about/page.tsx` | no |
| 2 | Ligar os campos nos componentes públicos (abaixo) | builder-site | `src/components/about/**`, `AboutPageContent` | after 1 |

## Wire para builder-site (usar `readAboutPage()` -> `{ settings, order }`)
- `AboutPageContent`: renderizar blocos na ordem de `order` (ids: institutionalImage, callout, culture, impact, presence, mission, vision, values; já filtrados por enabled). `presence` = `<GlobalPresence/>`. Respeitar `settings.sections.hero.enabled` (hero/h1).
- `AboutMission`: título H2 = `mission.eyebrow` (sai de `t("purpose.eyebrow")`). `AboutVision`: se `vision.eyebrow` preenchido, mostrar acima do título.
- `AboutCorporateCulture`: `item.ctaLabel ?? labels.cultureCtaLabel`, `item.ctaHref || labels.cultureCtaHref`; imagem de fallback = `culture.fallbackImage.src/alt` (substitui `/assets/about/institutional.png` e o alt fixo).
- `NumbersGrid`: valor pendente = `labels.impactPendingValue`; aria = `pickLocalized(labels.impactPendingAria).replace("{label}", label)`.
- Hero: `hero.eyebrow` e `meta.title/description` (metadata da página).
- Timeline/People/Honors: sem uso na página; se voltarem, usar `timeline.prevLabel/nextLabel`, `people.*`, `honors.*`.

## i18n
Novas chaves em `messages/en/admin.json`: `website.about.other.*`; removidas `otherSectionsStats`, `otherSectionsImages`. i18n agent deve espelhar.

## Acceptance criteria
- [x] defaults = conteúdo atual; normalize retrocompatível; texto simples, links e imagens validados na escrita
- [x] rota PUT/GET inalterada (cmsGuard, aprovação, leitura estrita)
- [ ] lint + test + build pass (i18n:check depende do agente i18n)

## Risks / notes
- Sanitização na escrita (`sanitizeAboutPageSettings`): imagens fora de `/uploads`, `/assets`, storage Supabase e fora dos defaults viram vazias; links inválidos viram vazio.
