# ROPA: contas de cliente do webshop (Oboya)

Registro das operações de tratamento (LGPD art. 37 / GDPR art. 30). Versão do aviso de privacidade: `2026-12-09` (`PRIVACY_NOTICE_VERSION`). Revisar a cada mudança de operador, finalidade ou retenção.

- **Controlador:** Oboya Horticulture.
- **Encarregado (DPO):** configurável em Admin > Settings (`privacy.dpoEmail`); padrão `info@oboya-horticulture.com`.

## 1. Operações de tratamento

| # | Operação | Finalidade | Base legal | Titulares | Dados | Origem | Retenção |
|---|----------|-----------|-----------|-----------|-------|--------|----------|
| 1 | Cadastro e login (OTP por e-mail; senha/OAuth atrás de flags) | Autenticar e manter a conta | Execução de contrato / procedimentos preliminares (LGPD art. 7, V; GDPR art. 6(1)(b)) | Clientes e contatos de empresas | E-mail, país, idioma, hash de IP (HMAC), sessão | Titular | Enquanto a conta existir; `auth.users` removido na exclusão |
| 2 | Perfil pessoal | Contato comercial e preenchimento do RFQ | Contrato | Clientes | Nome, telefone E.164, cargo | Titular | Anonimizado/removido na exclusão |
| 3 | Conta comercial e endereços | Faturamento, entrega, cotação | Contrato; obrigação legal (documentos fiscais) | Clientes (PF e PJ) | Razão social, documento fiscal por país (CNPJ, CPF, EIN, VAT, etc.), endereços | Titular | Empresa sem pedidos: removida na exclusão. Com pedidos: anonimizada, pedidos mantidos |
| 4 | Equipe e convites | Compartilhar a conta com colegas | Contrato; legítimo interesse do titular da conta | Membros convidados | E-mail do convidado, papel, token (hash) | Owner/admin | Convites: 30 dias após expirar |
| 5 | Pedidos, cotações, aceites, mensagens | Atender RFQ, formalizar cotação | Contrato; obrigação legal e exercício regular de direitos (LGPD art. 7, II e VI) | Clientes | Itens, versões de cotação, aceites, mensagens, eventos | Titular e equipe de vendas | **5 anos** (mantidos sem o perfil pessoal após exclusão) |
| 6 | Histórico de cotações antigas | Mostrar cotações anteriores vinculadas ao e-mail verificado | Contrato / legítimo interesse | Clientes | Referência, data, itens, status | Formulário público | Vínculo removido na exclusão |
| 7 | E-mail transacional (fila `customer_email_outbox`) | Avisos de pedido, convite, exclusão/exportação | Contrato | Clientes | E-mail, template, idioma, parâmetros curtos (sem corpo) | Sistema | `sent` 30 dias; itens `queued` cancelados na exclusão |
| 8 | Preferências de notificação | Respeitar `notify_order_updates` / `notify_messages` | Contrato (pedidos); legítimo interesse (mensagens) | Clientes | Flags no perfil | Titular | Enquanto a conta existir |
| 9 | Marketing (opt-in) | Novidades e ofertas | **Consentimento** (LGPD art. 7, I) versionado e com data | Clientes | Flag + `customer_consents` (tipo, versão, data, hash de IP) | Titular | Até revogação; histórico de consentimento mantido como prova |
| 10 | Consentimento ao aviso de privacidade | Comprovar ciência do aviso | Obrigação legal / prestação de contas | Clientes | Versão, data, hash de IP | Titular | Enquanto a conta existir; removido com o usuário |
| 11 | Exportação de dados | Direito de acesso e portabilidade (LGPD art. 18; GDPR art. 15, 20) | Obrigação legal | Clientes | JSON com perfil, empresa, endereços, pedidos, mensagens, histórico, consentimentos | Sistema | Não armazenado; evento em auditoria (1 por 24 h) |
| 12 | Exclusão de conta | Direito de eliminação (LGPD art. 18, VI) | Obrigação legal | Clientes | RPC `customer_delete_account` + remoção em `auth.users` | Titular | Auditoria sem PII (ids e hash de IP) |
| 13 | Auditoria de ações da conta (`customer_audit_log`) | Segurança e prestação de contas | Legítimo interesse; obrigação legal | Clientes e equipe | Ação, ids, hash de IP | Sistema | Revisar prazo (sugestão: 12 meses) |
| 14 | Proteção contra bots (Turnstile) | Segurança de login e RFQ | Legítimo interesse | Visitantes | Token do desafio, IP | Navegador | Conforme Cloudflare |

## 2. Operadores e transferência internacional

| Operador | Papel | Local | Dados | Fundamento |
|----------|-------|-------|-------|-----------|
| Supabase | Banco, autenticação, storage | **EUA (AWS us-west-2, Oregon)** | Todos os dados das operações 1 a 13 | LGPD art. 33, II e GDPR cap. V: cláusulas contratuais padrão do DPA público (https://supabase.com/legal/customer-resources/data-processing-addendum) |
| Simply.com | E-mail transacional e códigos OTP (SMTP) | Dinamarca (UE) | Endereço do destinatário, assunto e corpo em trânsito | DPA do provedor; UE com decisão de adequação |
| Cloudflare (Turnstile) | Anti-bot | Global | Token e IP | DPA do provedor |
| Vercel | Hospedagem da aplicação | EUA/global | Requisições HTTP, logs | DPA do provedor |
| CRM da Oboya | Gestão comercial | A confirmar | Solicitações de cotação | Contrato |

Se o Resend for ativado (plano 16.5), incluí-lo como operador nos EUA.

## 3. Medidas de segurança (resumo)

RLS ativa em todas as tabelas, bloqueio entre contas de cliente e de staff, validação com `getUser()`, verificação de origem e limites de taxa nas rotas, documentos fiscais mascarados em listas e logs, exportação sem notas internas nem e-mails de terceiros, outbox sem corpo de e-mail, exclusão com revalidação de login recente e confirmação do e-mail digitado.

## 4. Direitos do titular

| Direito | Canal |
|---------|-------|
| Acesso e portabilidade | `/account/privacy` (JSON, 1 por 24 h) |
| Retificação | `/account/profile`, `/account/company` |
| Eliminação | `/account/privacy` (bloqueada se for o último owner de equipe com membros) |
| Revogação de consentimento | `/account/privacy` (marketing) |
| Demais pedidos | Encarregado (DPO), atendidos pelo admin com registro em `cms_audit_logs` |

## 5. Pontos em aberto

- Prazo de retenção do `customer_audit_log`.
- Local de tratamento do CRM.
- Aviso legal: o texto jurídico da versão `2026-12-09` é de responsabilidade do jurídico (estrutura já exposta no site).
