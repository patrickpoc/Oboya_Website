# Redesign do editor do mapa (admin › Presença global › Mapa)

- status: done (task 1); task 2 (i18n) pending
- requested: 2026-12-01 · by: Patrick (via orquestrador) — "está um pouco difícil de usar"

## Goal
Tornar `/admin/global-presence/map` claramente mais fácil de usar sem mudar o modelo de dados, a API de leitura/gravação (`GET /api/cms/map-locations`, `PUT /api/map-locations`), permissões ou o fluxo de importação de empresas overseas. Toda capacidade atual é preservada (adicionar/remover país e escritório, arrastar pinos, posicionar clicando no mapa, bandeira, hub/`sendOnly`, campos traduzidos nas 4 línguas, e-mail + `showEmail`/`showPhone`, IDs editáveis, idioma do preview, toggle de conexões, importação overseas, pré-visualização do painel público).

## Problemas atuais (diagnóstico)
1. **Navegar entre ~21 países e seus escritórios**: a lista de países fica escondida no rodapé da coluna direita (`max-h-48`), sem busca, sem status; escritórios são chips pequenos cujo rótulo muda conforme o idioma ativo.
2. **Colocação de pinos**: qualquer clique no fundo do mapa cria um país novo ("new-location") — fácil criar lixo sem querer. A posição só aparece como texto, não é editável.
3. **Campos em 4 idiomas**: um único seletor de idioma controla país e escritório ao mesmo tempo; não há indicação de quais idiomas estão vazios; o nome do país (1 campo) exige 4 cliques para ver tudo.
4. **Salvar / estado sujo**: botão "Salvar" sempre igual, sem indicação de alterações pendentes, sem proteção contra sair da página, sem "descartar".
5. **Validação**: erros só aparecem depois do PUT, com mensagens técnicas (`locations[3].offices[0].id is required`); nada avisa que um escritório está sem e-mail ou sem nome de empresa.
6. **Descobribilidade**: formulário é uma coluna longa e homogênea (ID, bandeira em grade com ~250 botões, checkboxes, nome, escritório...). Campos "avançados" (IDs) misturados aos campos principais. Botão "Sair" redundante com a topbar. Título duplicado com o `AdminPageHeader`.
7. **Ações destrutivas** (excluir país / remover escritório) sem confirmação.

## Layout proposto
- **Barra de ações** no topo: Importar overseas · Adicionar país · Posicionar no mapa (modo explícito) · estado (“Alterações não salvas” / “Tudo salvo”) · Salvar.
- **Master–detail** (`MasterDetailLayout`, lista 300px sticky):
  - **Esquerda**: busca (nome em qualquer idioma ou id), lista de países com bandeira, nome, nº de escritórios, badges (Hub, Só envia), ícone de aviso com os problemas e ponto laranja quando o país tem alterações não salvas. Rodapé com "Adicionar país".
  - **Direita**:
    1. **Mapa** (preview ao vivo): clique no pino seleciona o país; arraste move; clicar no fundo só cria país quando o modo "Posicionar no mapa" está ativo (Esc cancela). Seletor de idioma do preview e toggle de conexões na mesma faixa.
    2. **País**: cabeçalho com bandeira/nome/id e botão Excluir (com confirmação). Nome do país nos 4 idiomas lado a lado; bandeira via `<select>` pesquisável por nome (+ preview); switches Hub e Só envia; posição X/Y editável; seção "Avançado" recolhida com o ID.
    3. **Escritórios (N)**: cartões recolhíveis (cabeçalho = empresa/cidade + badges "E-mail oculto"/"Telefone oculto"/aviso). Dentro: E-mail (validação inline) + switch "Mostrar e-mail"; abas de idioma (com ponto nos idiomas incompletos) sobre os campos traduzidos agrupados em Identidade / Contato / Detalhes; botão "Preencher idiomas vazios a partir do inglês"; "Avançado" com ID; Remover (confirmação; desabilitado quando é o último).
    4. **Pré-visualização do painel público** (`MapLocationInfoPanel`) no idioma do preview.
- **Barra inferior fixa** (`EditorGuard`): aparece só com alterações pendentes — Descartar (confirmação) + Salvar; aviso `beforeunload`/links internos.
- **Validação**: `validateMapLocations` roda no cliente; erros bloqueiam o Salvar e aparecem em lista; avisos não bloqueantes (sem e-mail, sem empresa, sem bandeira, sem nome em inglês) aparecem na lista e nos cartões.

## Tasks
| # | Task | Agent | Files | parallel |
|---|------|-------|-------|----------|
| 1 | Reescrever `MapLocationEditor.tsx` com o layout acima; `page.tsx` inalterado em comportamento; novas chaves só em `messages/en/admin.json` | builder-admin | `src/components/admin/MapLocationEditor.tsx`, `messages/en/admin.json` | no |
| 2 | Espelhar chaves novas para pt-BR, es, zh-CN | i18n | `messages/{pt-BR,es,zh-CN}/admin.json` | no (depois de 1) |

## i18n
Novas chaves em `admin.globalPresence.map.*`: `countries`, `searchCountries`, `noMatches`, `officesCount`, `hubBadge`, `placeOnMap`, `placeOnMapHint`, `placingActive`, `cancelPlacing`, `mapHint`, `countryName`, `flagHint`, `position`→mantida, `positionHint`, `advanced`, `idHint`, `officeIdHint`, `deleteCountryTitle`, `deleteCountryBody`, `removeOfficeTitle`, `removeOfficeBody`, `lastOfficeHint`, `discardTitle`, `discardBody`, `emailMissing`, `emailInvalid`, `fillFromEnglish`, `fillFromEnglishHint`, `sectionIdentity`, `sectionContact`, `sectionDetails`, `emailHidden`, `phoneHidden`, `untranslated`, `validationErrors`, `selectCountryHint`, `issues.{noCountryName,noFlag,officeNoEmail,officeInvalidEmail,officeNoCompany}`. Reutilizadas: `admin.common.{search,discard,unsavedChanges,allChangesSaved,delete,remove,cancel,saving,saved,saveChanges,email,noFlag,hidden}`.

## Acceptance criteria
- [ ] Mesmo payload enviado ao `PUT /api/map-locations` para as mesmas edições (shape `MapLocationsData` intacto); `GET /api/cms/map-locations` continua sendo a fonte.
- [ ] Clique acidental no mapa não cria país; o modo "Posicionar no mapa" cria e seleciona.
- [ ] Barra de alterações pendentes aparece/desaparece corretamente; descartar restaura o último estado salvo; sair com alterações pede confirmação.
- [ ] Excluir país / remover escritório pedem confirmação; o último escritório não pode ser removido.
- [ ] Importação overseas mantém o fluxo "merge em memória → revisar → Salvar".
- [ ] Teclado: lista, abas de idioma (setas), switches e campos com `label`/`htmlFor`; responsivo abaixo de `lg`.
- [ ] Somente tokens `oboya-*`/semânticos; sem dependências novas.
- [ ] lint + i18n:check (após task 2) + test + build pass.

## Risks / notes
- `MapLocationEditor.tsx` é arquivo de agente único (regra 7). `src/lib/map-locations.ts`, `map-overseas-import.ts`, `data/map-locations.json` e seus testes têm alterações não commitadas de outra tarefa e **não** são tocados.
- O botão "Sair" do editor foi removido: a topbar do admin já oferece logout (capacidade não perdida).
- Validação no cliente usa a mesma `validateMapLocations` do servidor; a resposta do servidor continua sendo exibida em caso de erro.
