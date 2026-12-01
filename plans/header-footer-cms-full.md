# Header e Footer editáveis no CMS (completo)

- status: in-progress (admin/lib prontos; falta fiação do site)
- requested: 2026-12-01 · by: Patrick

## Goal
Tornar quase todo o Header e o Footer públicos editáveis em `/admin/website/header` e `/admin/website/footer`, com defaults idênticos ao que está hard-coded hoje (site igual até alguém editar). Sem migração: documentos `site-header` e `site-footer` em `cms_documents`.

## Auditoria (antes -> agora)
| Item | Antes | Agora (CMS) |
|------|-------|-------------|
| Links desktop esquerda/direita (Solutions, About / FAQ, Shop) | `getMainNavigation` + `messages/nav` + hrefs fixos em `Navbar.tsx` | `leftLinks`, `rightLinks` (4 locales, href, ligar/desligar, ordem) |
| Menu completo (Home ... Contact Us) | hrefs/labels fixos em `MobileNav.tsx` | `menuLinks` |
| Botão "Contact us" (+ rótulo curto mobile) | `nav.contact`, `footer.contact`, href fixo | `cta` (enabled, label, shortLabel, href) |
| Logo | `/assets/logo.svg` fixo em `Logo.tsx` | `logoImage` (vazio = padrão) |
| Seletor de idioma | sempre visível | `showLanguageSwitcher` |
| Email do rodapé | `siteConfig.company.email` | `email` (vazio = oculta) |
| Telefone / endereço / escritórios | `siteConfig.company.*` sem uso no footer | `phone`, `offices[]` (padrão vazio, nada aparece) |
| Redes sociais | `siteConfig.social` (LinkedIn, Instagram) + paths SVG no `Footer.tsx` | `social[]` com rede (linkedin, instagram, facebook, youtube, x, tiktok) -> ícone, URL https |
| Colunas e links (Company, Resources, Shop) | `getFooterNavigation` + messages | `columns[]` (título 4 locales, links, ordem, ligar/desligar) |
| Links legais (Privacy, Terms) | `getFooterNavigation().legal` | `legalLinks` |
| Cookie settings / Admin login | messages, sempre visíveis | `cookieSettings`, `adminLogin` (toggle + rótulo) |
| Copyright | `siteConfig.name` + `footer.rights` | `companyName`, `rights` (o ano segue automático) |
| Tagline sob o logo | não existe | `tagline` (vazio = oculta) |
| Newsletter | não existe no site nem backend | FORA DE ESCOPO (sem endpoint de inscrição) |
| Aria labels (`nav.mainNav`, `openMenu`, `menuTitle`) | messages | continuam em `messages` (a11y, não editorial) |

## Tasks
| # | Task | Agent | Files | parallel |
|---|------|-------|-------|----------|
| 1 | Modelos, defaults, normalize, validação, readers, API, aprovações, editores, testes | builder-admin | `src/lib/cms/repositories/{header,footer}-repository.ts`, `site-chrome-{shared,text}.ts`, `src/lib/cms/server/{header,footer}.server.ts`, `src/app/api/cms/site-{header,footer}`, `src/components/admin/site-chrome/**`, páginas admin, `readers/index.ts`, `approval-appliers`, `change-types`, `__tests__/site-chrome.test.ts` | feito |
| 2 | Fiar Navbar/MobileNav/Footer/Logo nos readers | builder-site | `src/components/layouts/**`, `SiteLayout.tsx`, `src/components/brand/Logo.tsx` | não (depois do 1) |

## Fiação para o builder-site (exata)
- `readSiteHeader(locale)` e `readSiteFooter(locale)` em `@/lib/cms/readers` (server, `cache`, leitura tolerante, já filtram itens desligados e resolvem o idioma com fallback en).
- Header: `{ logoImage, leftLinks[], rightLinks[], menuLinks[], cta: {label,shortLabel,href}|null, showLanguageSwitcher }`. Navbar é client component: ler no `SiteLayout` (server) e passar por prop (`header`). Substituir `leftNav/rightNav` (hoje `pick([...])`), `mainNavigation` do `HeroMenuButton` (lista de `MobileNav.tsx`), `contactLabel`/`href="/contact"` (3 variantes; mobile hero usa `shortLabel`), `LanguageSwitcher` condicionado a `showLanguageSwitcher`, `Logo` com `src={logoImage || "/assets/logo.svg"}`. Hrefs podem ser internos (usar `Link` do i18n), https/mailto/tel (usar `<a>`; https com `rel="noopener noreferrer"`).
- Footer: `{ tagline, email, phone, offices[{name,address,phone,email}], social[{network,url}], columns[{title,links[]}], legalLinks[], cookieSettings: string|null, adminLogin: string|null, companyName, rights }`. Ícones: `SOCIAL_NETWORKS[network].path` e `.label` (aria-label) de `@/lib/cms/repositories/site-chrome-shared` (viewBox 24, fill currentColor). Grid atual `lg:grid-cols-6`: usar `columns.length` colunas (hoje 3). Copyright: `© {ano} {companyName}. {rights}`. Email -> `mailto:`; phone -> `tel:` (sem espaços). Esconder bloco se vazio.
- `siteConfig.social/company` pode seguir usado em JSON-LD/metadata.

## i18n
New/changed keys in `messages/en/admin.json`: `admin.website.header.*` (inclui `links.*`, usado também pelo footer) e `admin.website.footer.*`. Rodar o agente `i18n` depois.

## Acceptance criteria
- [x] Defaults == site atual (teste compara com `messages/*/{nav,footer}.json` e `getMainNavigation/getFooterNavigation` nos 4 idiomas)
- [x] Normalize retrocompatível/tolerante; links validados (interno, https, mailto, tel); PUT retorna 400 com `fields`
- [x] Aprovações e auditoria como as demais páginas (`website.header`, `website.footer` agora `available`)
- [ ] builder-site fia os readers
- [ ] i18n espelha chaves; lint + test + build passam

## Risks / notes
- Paths SVG de facebook/youtube/x/tiktok escritos de memória (simple-icons); conferir visualmente.
- `ImageField` do logo aceita só `/uploads`, `/assets` ou Supabase público (raster); SVG customizado é rejeitado por `sanitizeSiteImageUrl` (o logo padrão `.svg` fica via "vazio").
- Salvar revalida o layout inteiro (`revalidateSiteLayout`), pois header/footer estão em todas as páginas.
