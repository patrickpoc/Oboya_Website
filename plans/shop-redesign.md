# Redesign visual do webshop (home e página de produto)

status: proposto · requested: 2026-12-05 · by: Patrick · executor: Fable 5.1 (esforço médio)

## Context

O Patrick enviou três mockups:
- a home do shop;
- uma página de produto com preço;
- uma página de produto "on demand".

O objetivo é deixar o shop com cara de e-commerce B2B, seguindo a identidade Oboya (tokens `oboya-*`, TITLE/BODY_CLASS).

**Limite:** não existe pagamento nem logística. O checkout é um pedido de cotação (RFQ, `submitRfq` → `/api/shop/rfq`).

**O que fazer com os blocos do mockup que dependem disso** (Buy now, cartão/ACH, frete por CEP, prazo de entrega, "Ships from Miami", cupom aplicado, Net 30):
- não implementar agora;
- deixar o layout preparado para eles;
- trocar pelo equivalente que existe hoje, sempre como "na cotação".

### Como o shop está hoje
- **Página do shop:** `ShopPageContent.tsx` = banner, `ShopToolbar` (país, moeda, busca, ordenação) e filtros com grade.
- **Lista única:** `items` no `ShopContext` (localStorage `oboya-shop-quote`) serve como lista de cotação. Não há carrinho separado.
- **Modos de venda:** `saleMode` = `stock` (preço estimado) ou `quote` (sob consulta).
- **Página de produto:** `ProductDetailView.tsx` = galeria, painel de compra, descrição, specs, downloads e carrossel de relacionados.
- **O que não existe:** contas de cliente, favoritos, vistos recentemente, preço "de/por", cupons funcionais (só a UI desativada em `CheckoutCouponCard`) e número de vendas.
- **"Mais pedidos":** hoje é só `popular-products.server.ts`, que conta os RFQs.

## Escopo desta entrega (fase 1, sem backend novo)

### A. Estrutura do shop (vale para todas as páginas `/shop/**`)
- **Header do shop**, no lugar da `ShopToolbar` atual:
  - linha 1: "Shop", busca grande (produto, SKU, categoria) e **Lista de cotação (N)**. O ícone de carrinho só aparece quando existir checkout de verdade;
  - linha 2: "Todas as categorias" (mega menu de categorias e subcategorias), "Mais pedidos", "Sob consulta / Ask for quotation" e, à direita, país e moeda.
- **Ordenação e visualização:** continuam na área do catálogo.
- **Navbar do site:** não muda.

### B. Home do shop (`/shop` sem filtros; com filtro ou busca, mostra o catálogo como hoje)
1. **Hero em carrossel:** slides editáveis no CMS, aproveitando a configuração do banner atual (`ShopConfig.banner` → `banners[]`), com dois botões (ver produtos e pedir cotação).
2. **Comprar por categoria:** grade de cartões, um por categoria, com imagem, subcategorias de exemplo e link "Ver categoria".
3. **Mais pedidos:** carrossel de produtos, usando `popular-products` (contagem de RFQs) com `boost` como desempate.
4. **Vistos recentemente** (pedido pelo usuário):
   - guardados no navegador (localStorage, até 12, com try/catch);
   - aparecem na home e no fim da página de produto;
   - não exigem conta.
5. **Sugestões para você:** produtos das categorias vistas recentemente, com chips por categoria. É só no navegador e não precisa de conta.
6. **Navegar por departamento:** faixa de ícones.
7. **Faixa de confiança, sem prometer o que não existe:**
   - "Direto da fábrica";
   - "Qualidade inspecionada na origem";
   - "Cotação respondida em até 24h";
   - "Suporte do time comercial".
   - Os textos são editáveis no CMS.

### C. Página de produto
- **Breadcrumb:** Shop › Categoria › Produto, no lugar de "Continue browsing".
- **Coluna 1, galeria:** miniaturas na lateral, sem mudar o componente atual.
- **Coluna 2, informações:**
  - categoria;
  - título (TITLE_CLASS);
  - SKU;
  - resumo;
  - chip de MOQ ou de opções;
  - specs principais em tabela curta, com as 4–5 primeiras de `specs`;
  - bullets de benefícios, editáveis por produto ou padrão do shop.
- **Coluna 3, painel de compra (sticky):**
  - **Produto com preço:** preço estimado, seletor de variação (os swatches/variações atuais), MOQ, quantidade, "Adicionar à cotação" e "Falar com vendas".
  - **Produto sob consulta:** selo "Sob consulta", caixa explicando a cotação e tabela com MOQ, "Preço: na cotação" e "Prazo: na cotação".
  - **Nos dois casos:** "Vendido por Oboya Horticulture".
  - **Sem** Buy now, frete por CEP nem bandeiras de pagamento.
- **Abaixo:** abas Relacionados, Especificações, Descrição e Downloads (com âncoras, e no celular viram acordeão). O carrossel de relacionados existente vai para dentro da aba.
- **Card de produto:** atualizado no visual do mockup.
  - **Topo:** selo (Novo, Mais pedido), imagem e nome.
  - **Linha de baixo:** SKU, preço/unidade com centavos menores, MOQ e "Pedir cotação" para os produtos sob consulta.
  - **Favorito:** só se for aprovado (ver as decisões).

### D. Decisões do Patrick (2026-12-05), que entram nesta fase
- **Favoritos no navegador:**
  - coração nos cards e na página de produto;
  - página `/shop/favorites` e contador no header;
  - guardados no localStorage, com try/catch;
  - estrutura pronta para sincronizar com uma conta no futuro.
- **Ofertas como vitrine manual:**
  - flag "Oferta" por produto no admin, com selo "Oferta" no card e na página de produto;
  - faixa "Ofertas" na home e filtro "Ofertas" no header;
  - **sem preço anterior e sem SQL:** guardar em `tags` (por exemplo, uma tag reservada `offer`) ou num campo existente. Conferir antes de criar coluna.
- **Mais pedidos:** primeiro os produtos com `boost` (ordem decrescente), depois os mais cotados em RFQs dos últimos 90 dias (`popular-products.server.ts`), sem repetir e só publicados. A lógica fica numa função pura com testes.
- **Mega menu "Todas as categorias":** painel com categorias e subcategorias, com ícone e imagem, que no celular vira um drawer.
- **Busca com sugestões:**
  - enquanto a pessoa digita (com debounce), mostra até 6 produtos (foto, nome, SKU) e as categorias encontradas;
  - teclado acessível;
  - a busca roda no cliente, sobre o catálogo já carregado.
- **Comparar produtos:**
  - até 3 produtos, marcados no card e na página de produto;
  - uma barra flutuante leva a `/shop/compare`;
  - a tabela usa as specs alinhadas por rótulo, além de preço, MOQ e modo de venda;
  - guardado no localStorage.

## Pipeline futura (depende de pagamento, logística ou contas, e não entra agora)
- **Pagamento:** checkout com pagamento (Stripe, cartão/ACH/wire), Buy now e carrinho separado da cotação.
- **Logística:** frete por CEP, prazo de entrega e "Ships from Miami".
- **Contas de cliente:** sign in, histórico, "comprar de novo", favoritos sincronizados e "Gerenciar interesses".
- **Cupons, preço de/por, oferta do dia com contador e preço por volume:** precisam de um modelo de preço promocional no admin e de regra no checkout.
- **Faixas de preço por quantidade:** "2 t / 3 t / 5 t" já funciona como variação. Faixas de preço por quantidade são outro modelo.

## Arquivos principais
- **Novos:** `src/components/shop/home/*` (hero, categorias, mais pedidos, vistos, sugestões, departamentos, confiança), `src/components/shop/header/ShopHeader.tsx` e `src/lib/shop/recently-viewed.ts` (com testes).
- **Alterados:**
  - `ShopPageContent.tsx` (home ou catálogo);
  - `ProductDetailView.tsx` (layout em 3 colunas e abas);
  - `ProductCard.tsx`;
  - `ShopConfig` (banners[], textos de confiança e bullets padrão) e o editor dele no admin;
  - `messages/en/shop.json`.
- **Reaproveitados:**
  - `RelatedProductsCarousel`;
  - `useHorizontalCarousel`;
  - `popular-products.server.ts`, exposto numa rota pública cacheada;
  - `ProductGallery`;
  - `ColorSwatchGroup`.

## Execução
1. **Fable 5.1, esforço médio:** implementação de A, B e C, na branch `feat/shop-redesign`.
2. **i18n:** traduções.
3. **Revisão:** reviewer, e security-reviewer se houver uma nova rota pública.
4. **Checagens:** lint, i18n, testes, build, e2e e prints em 1440 e 390 px da home, de um produto com preço e de um sob consulta.

## Verificação
- **Home do shop:** carrega os blocos, sem rolagem horizontal no celular.
- **Busca e filtros:** continuam levando ao catálogo atual.
- **Vistos recentemente:** atualizam ao abrir produtos e não quebram em aba anônima.
- **Página de produto:**
  - com preço: preço, variação e cotação funcionam;
  - sob consulta: mostra o painel de cotação;
  - relacionados aparecem na aba.
- **Lista de cotação:** o contador no header reflete os itens, e o checkout (RFQ) segue funcionando.
- **E2E smoke:** passa, com testes atualizados para o header novo.
