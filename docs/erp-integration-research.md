# Pesquisa de requisitos: integração com ERP (Kingdee e QuickBooks Online)

> Status: levantamento preliminar (dez/2026). Nenhum código implementado. Itens marcados **[verificar]** vieram de fontes secundárias ou da documentação conhecida até o momento e precisam ser confirmados com a documentação oficial/fornecedor antes do desenho final.

## 1. Contexto do site

- Next.js 16 na Vercel + Supabase (Postgres com RLS).
- Entidades: catálogo de produtos (SKU, variantes), contas de clientes e empresas, RFQ (cotação) → pedido com status, integração CRM via webhooks assinados.
- Padrões já existentes reutilizáveis: tabela de **outbox** + cron na Vercel (`src/app/api/cron/crm-sync`, `email-outbox`), webhooks assinados (HMAC), rate limit compartilhado.

## 2. Princípios de sincronização (recomendação para ambos os ERPs)

| Dado | Fonte da verdade | Direção |
|------|------------------|---------|
| Produto / SKU (código, unidade, dados fiscais) | ERP | ERP → site (o site enriquece com conteúdo de marketing, imagens, traduções) |
| Estoque disponível | ERP | ERP → site |
| Preço de lista / tabela de preços por cliente | ERP | ERP → site |
| Cliente / empresa (cadastro novo) | Site (captação) | site → ERP; depois ERP é dono dos dados fiscais/crédito |
| RFQ / cotação | Site | site → ERP (Estimate / Sales Quotation) |
| Pedido confirmado | Site cria; ERP executa | site → ERP; status ERP → site |
| Expedição / faturamento / impostos | ERP | ERP → site (apenas leitura) |

Regras: chave externa (`erp_id`, `erp_sync_token`/versão) em cada tabela espelhada; o site nunca sobrescreve campos cujo dono é o ERP.

## 3. Kingdee

### 3.1 Qual produto
A Kingdee tem várias linhas; a escolha muda API e região:
- **金蝶云·星空 (Kingdee Cloud Galaxy / "K/3 Cloud")**: ERP de médio porte, SaaS público ou on‑premise/privado. É o mais provável para uma operação industrial/hortícola. API: **WebAPI do K/3 Cloud** (endpoints `Kingdee.BOS.WebApi.ServicesStub.DynamicFormService.{Save,View,ExecuteBillQuery,Submit,Audit}.common.kdsvc`) e o **Open Platform / API gateway** com assinatura.
- **金蝶云·苍穹 (Cosmic)**: plataforma PaaS em que roda o 星瀚 (Constellation, grandes empresas). API OpenAPI própria do Cosmic.
- **Kingdee International (Hong Kong / Sudeste Asiático)**: distribui Galaxy / versões internacionais em inglês. **[verificar]** disponibilidade de documentação em inglês e de nuvem pública fora da China.
- **精斗云 / KIS**: pequenas empresas — improvável.

### 3.2 Autenticação
- Modelo antigo: login de sessão (`ValidateUser` / `LoginByAppSecret`) com AcctID (data center), usuário, AppID, AppSecret → cookie de sessão.
- Modelo novo (nuvem pública, gateway): **assinatura da API** com AppID + AppSecret (HMAC sobre cabeçalhos/timestamp/nonce). Fontes da comunidade indicam que a nuvem pública mais recente pode **obrigar o uso do gateway** com assinatura. **[verificar]**
- O AppID/AppSecret é gerado no cliente Kingdee em "第三方系统登录授权" (autorização de login de sistema terceiro), vinculado a um usuário de integração com permissões mínimas.
- SDKs oficiais: Java, .NET, Python (e comunidade). **Não há SDK Node oficial** conhecido **[verificar]** → implementar cliente HTTP simples em TypeScript (o protocolo é JSON sobre HTTPS).

### 3.3 Eventos / push
- 星空 suporta "消息推送"/ plug‑ins de servidor e serviços de execução agendada; push de eventos para HTTP externo normalmente exige **plug-in customizado** ou middleware (ex.: plataforma de integração da Kingdee / 集成云) **[verificar]**.
- Recomendação: **polling incremental** por `FModifyDate` via `ExecuteBillQuery` (cron 5–15 min) e, se Oboya tiver parceiro Kingdee, plug‑in que chama um webhook assinado nosso.

### 3.4 Limites, região e dados
- Limites de taxa: não documentados publicamente de forma clara; dependem do gateway/licença **[verificar]**. Assumir baixo volume, lotes e backoff.
- Residência de dados: nuvem pública de 星空 roda na China continental (Huawei/Alibaba Cloud). Chamadas da Vercel (EUA/UE) → latência e possíveis restrições de rede/ICP; considerar Vercel Function em `hkg1` ou proxy em Hong Kong/Singapura. Dados pessoais de clientes estrangeiros saindo para a China → avaliar PIPL/LGPD/GDPR.
- Se on‑premise: o servidor precisa estar exposto via HTTPS (ou túnel/VPN) — sem isso a Vercel não alcança.

### 3.5 Mapeamento de objetos (星空)

| Site | Kingdee 星空 (FormId) | Observação |
|------|------------------------|------------|
| Produto / SKU | 物料 `BD_MATERIAL` | Código do material = SKU |
| Estoque | 即时库存 `STK_Inventory` (consulta) | Por armazém/organização |
| Tabela de preços / preço por cliente | 销售价目表 `SAL_PRICELIST` | Pode ter preço por cliente/grupo |
| Cliente / empresa | 客户 `BD_Customer` | Contatos: `BD_CommonContact` |
| RFQ / cotação | 销售报价单 `SAL_QUOTATION` | Save → Submit → Audit |
| Pedido | 销售订单 `SAL_SaleOrder` | |
| Expedição | 发货通知单 `SAL_DELIVERYNOTICE` / 销售出库单 `SAL_OUTSTOCK` | Status → site |
| Fatura / impostos | 应收单 `AR_receivable` / 销售发票 | Imposto calculado no ERP (税率 no material/cliente) |
| Moeda | 币别 `BD_Currency` + taxa de câmbio | Multimoeda nativo |

## 4. QuickBooks Online (EUA)

### 4.1 API e autenticação
- REST v3 (`https://quickbooks.api.intuit.com/v3/company/{realmId}/...`) + GraphQL para alguns domínios.
- **OAuth 2.0 authorization code**: access token ~1 h, refresh token rotativo (~100 dias); o refresh token muda a cada renovação → **persistir o novo refresh token de forma atômica** (Supabase, criptografado), não em env var.
- Sandbox gratuito em developer.intuit.com; produção exige perfil de app, questionário de segurança/compliance e (para apps listados) revisão do App Store **[verificar]** — para app privado de uma única empresa, a revisão é mais leve.
- SDK Node oficial: `intuit-oauth` (OAuth); para dados, `node-quickbooks` (comunidade) ou fetch direto.

### 4.2 Limites
- 500 requisições/min por realmId (inclui batch); ~10 requisições concorrentes por realm; HTTP 429 em excesso. Fonte: Intuit "API call limits and throttles".
- Batch: até 30 operações por chamada.

### 4.3 Eventos
- **Webhooks**: notificação (só ids/entidade/operação) assinada com HMAC‑SHA256 (`intuit-signature`, verifier token). Precisa responder rápido e buscar o objeto depois. Sem garantia de entrega → complementar com **CDC**.
- **Change Data Capture (CDC)**: `GET /cdc?entities=Item,Customer,Invoice&changedSince=...` — retorna alterados até 30 dias atrás (máx. 1000 objetos por entidade) **[verificar]**.
- Recomendação: webhook → enfileira em outbox/inbox; cron diário de CDC para reconciliação.

### 4.4 Custos e planos
- **Intuit App Partner Program** (desde 2025): chamadas "Core" (criar/atualizar dados) grátis e ilimitadas; chamadas "CorePlus" (leituras/consultas) consomem créditos. Tier **Builder** gratuito com 500 mil créditos CorePlus/mês (bloqueia ao estourar); Silver ~US$ 300/mês, Gold ~US$ 1.700, Platinum ~US$ 4.500 **[verificar tabela oficial]**. Para o volume da Oboya, Builder deve bastar se a leitura for incremental (CDC) e não polling bruto.
- Assinatura do QBO: **estoque (Inventory Item com QtyOnHand)** exige **Plus ou Advanced**; Simple Start/Essentials não rastreiam estoque. **Sales Orders/Purchase Orders**: QBO não tem objeto SalesOrder nativo (só Estimate → Invoice); Advanced tem recursos extras de estoque/preço. **Price rules / preço por cliente**: limitado e **não exposto de forma completa na API** **[verificar]**.
- Multimoeda: precisa ser ativado na empresa (irreversível); cada Customer tem uma moeda fixa.

### 4.5 Mapeamento de objetos (QBO)

| Site | QBO | Observação |
|------|-----|------------|
| Produto / SKU | `Item` (Type=Inventory/NonInventory/Service), campo `Sku` | Inventory requer Plus/Advanced |
| Estoque | `Item.QtyOnHand` | Sem multiarmazém nativo (Advanced tem localizações limitadas) **[verificar]** |
| Tabela de preço / preço por cliente | `Item.UnitPrice`; Price Rules limitado | Preço por cliente provavelmente fica no site ou em campo custom |
| Cliente / empresa | `Customer` (empresa); contatos como sub‑customers ou só no site | `CurrencyRef` fixo |
| RFQ / cotação | `Estimate` | Status Pending/Accepted/Closed/Rejected |
| Pedido | `Invoice` (ou Estimate aceito → Invoice); `SalesReceipt` se pago à vista | Não há SalesOrder |
| Expedição | Campos `ShipDate`, `TrackingNum`, `ShipMethodRef` na Invoice | |
| Impostos | Automated Sales Tax (AST) calcula; `TxnTaxDetail` | Site mostra imposto "estimado" até a Invoice |
| Pagamento | `Payment` | Opcional |

## 5. Arquitetura proposta (comum)

1. **Tabelas** (nova migração): `erp_connections` (provedor, região, realm/acct, tokens criptografados via Supabase Vault/pgsodium), `erp_links` (entidade_site, id_site, id_erp, versão/SyncToken, last_synced_at), `erp_outbox` (operação, payload, idempotency_key, tentativas, próximo_retry, erro), `erp_inbox` (eventos de webhook recebidos, dedupe por id do evento).
2. **Saída (site → ERP)**: gravar no outbox na mesma transação do RFQ/pedido; cron `/api/cron/erp-sync` (padrão do `crm-sync`) processa lotes com backoff exponencial, máx. N tentativas, dead-letter visível no admin.
3. **Entrada (ERP → site)**: webhook assinado (QBO) ou polling incremental (Kingdee) → inbox → cron aplica upsert idempotente.
4. **Idempotência**: QBO aceita `requestid` na query para deduplicar criações; Kingdee — gravar `FBillNo`/número externo (campo customizado com o id do site) e consultar antes de recriar. Sempre `erp_links` antes de `create`.
5. **Segredos na Vercel**: client id/secret e AppID/AppSecret como env vars server-only (nunca `NEXT_PUBLIC_`); tokens OAuth rotativos no banco criptografados, acesso só por service role; webhook verifier token em env. Rotação documentada.
6. **Erros**: classificar 4xx de validação (não reenviar, alertar admin) vs 429/5xx/timeout (retry). Logar sem PII.
7. **Multimoeda**: guardar `currency` em cotação/pedido; o ERP é dono das taxas de câmbio.

## 6. Estimativa de esforço

| Fase | Escopo | QBO | Kingdee |
|------|--------|-----|---------|
| 0 | Descoberta, acesso sandbox/conta de teste, decisão de dono dos dados | S | M (acesso, idioma, rede) |
| 1 | Conexão/auth + tabelas + outbox/cron | S | M (assinatura, gateway, região) |
| 2 | Catálogo/preço/estoque ERP → site | M | M |
| 3 | Clientes + RFQ → Estimate/Quotation | M | M |
| 4 | Pedido → Invoice/SalesOrder + status/expedição de volta | M | L (workflow Submit/Audit, plug‑in de push) |
| 5 | Reconciliação, painel admin de erros, homologação | S | M |

S ≈ ≤1 semana, M ≈ 1–3 semanas, L ≈ >3 semanas (1 dev).

## 7. Riscos

- Kingdee: edição/versão desconhecida; documentação majoritariamente em chinês; rede China ↔ Vercel; push exige customização; parceiro Kingdee pode ser obrigatório para habilitar API/licença de integração.
- QBO: sem SalesOrder; preço por cliente fraco na API; estoque exige Plus/Advanced; refresh token expira se a integração ficar parada >100 dias; mudança de política de preços do App Partner Program.
- Ambos: duplicidade de cadastro de clientes; conflito de dono do dado; impostos divergentes entre site e ERP; LGPD/PIPL/GDPR na transferência de dados pessoais.

## 8. Perguntas em aberto para a Oboya

1. Qual produto Kingdee exatamente (星空 / 苍穹‑星瀚 / KIS / Kingdee International), versão, nuvem pública ou on‑premise, e em qual região/data center?
2. Há parceiro/implantador Kingdee? A licença inclui WebAPI/Open Platform e usuário de integração?
3. Os dois ERPs coexistem (ex.: China/Ásia em Kingdee, EUA em QBO)? Qual entidade/empresa vende para qual cliente?
4. Plano QBO atual (Essentials/Plus/Advanced)? Multimoeda e Automated Sales Tax ativos?
5. Quem é dono do cadastro mestre de produtos, clientes e preços? O site pode criar clientes no ERP automaticamente ou precisa de aprovação?
6. Preços por cliente/grupo existem hoje? Onde?
7. Estoque deve aparecer no site (quantidade exata, faixa ou só "disponível")? Multiarmazém?
8. Qual evento cria o pedido no ERP: RFQ aceito pelo cliente, aprovação interna, ou pagamento?
9. Volume esperado (SKUs, cotações/mês) para dimensionar limites e tier da Intuit.
10. Requisitos fiscais (nota fiscal/发票, sales tax por estado) e quem emite.

## 9. Fontes

- Intuit — API call limits and throttles: https://developer.intuit.com/app/developer/qbo/docs/learn/limits-and-throttles
- Intuit — Webhooks best practices: https://developer.intuit.com/app/developer/qbo/docs/develop/webhooks/best-practices
- Intuit — REST API features (batch, CDC): https://developer.intuit.com/app/developer/qbo/docs/learn/rest-api-features
- Intuit — App Partner Program FAQ: https://developer.intuit.com/app/developer/qbo/docs/get-started/partner-faq
- Apideck — QuickBooks API pricing and the Intuit App Partner Program: https://www.apideck.com/blog/quickbooks-api-pricing-and-the-intuit-app-partner-program
- Satva — QuickBooks API limits guide: https://satvasolutions.com/blog/quickbooks-online-api-limitations-guide
- Kingdee 社区 — 第三方系统集成/单点登录: https://vip.kingdee.com/article/45810419437731840 e https://vip.kingdee.com/article/619854357680632064
- YiKdWebClient (cliente WebAPI 星空, modos senha e assinatura via gateway): https://gitee.com/66tx/yi-kd-web-client · https://www.nuget.org/packages/YiKdWebClient/1.0.0.3
- Kingdee Open Platform (oficial, conferir): https://open.kingdee.com
- Intel partner showcase — Kingdee: https://www.intel.com/content/www/us/en/partner/showcase/storefront/a5S3b0000002nFpEAI/kingdee-software.html
