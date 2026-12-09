import { createTranslator } from "next-intl";
import { siteConfig } from "@/constants/site";
import type { EmailLocale, EmailParams, EmailTemplate, RenderedEmail } from "../types";

export type EmailMessages = Record<string, unknown>;

const LOCALES: EmailLocale[] = ["en", "pt-BR", "es", "zh-CN"];
export const normalizeEmailLocale = (v: unknown): EmailLocale =>
  LOCALES.includes(v as EmailLocale) ? (v as EmailLocale) : "en";

const BRAND = { blue: "#004F7C", orange: "#ea5744", soft: "#F1F5F1", dark: "#01203F" };

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

/** Accepts only site-relative paths; anything else falls back to the account home. */
export function safePath(path: unknown): string {
  return typeof path === "string" && /^\/(?!\/)[\w\-./?=&%#]*$/.test(path) ? path : "/account";
}

function missingLabels(t: (k: string) => string, missing: string[] | undefined) {
  return (missing ?? []).map((ref) => t(`fields.${ref.startsWith("document:") ? "document" : ref}`)).join(", ");
}

/** Localizes a YYYY-MM-DD(...) date; anything else is shown as given. */
function formatDay(value: string, locale: EmailLocale) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return value;
  const d = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? value : new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(d);
}

export type RenderContext = { locale: EmailLocale; dpoEmail: string; siteUrl?: string };

/** Pure: no I/O. `messages` is the `emails` namespace of the recipient's locale. */
export function renderEmail(
  template: EmailTemplate,
  params: EmailParams,
  messages: EmailMessages,
  ctx: RenderContext
): RenderedEmail {
  const t = createTranslator({ locale: ctx.locale, messages: { emails: messages }, namespace: `emails.${template}` } as never) as unknown as (
    key: string, values?: Record<string, string | number>
  ) => string;
  const c = createTranslator({ locale: ctx.locale, messages: { emails: messages }, namespace: "emails.common" } as never) as unknown as (
    key: string, values?: Record<string, string | number>
  ) => string;

  const base = (ctx.siteUrl ?? siteConfig.url).replace(/\/+$/, "");
  const path = safePath(params.path);
  // Admin pages are not localized.
  const link = path === "/admin" || path.startsWith("/admin/") ? `${base}${path}` : `${base}/${ctx.locale}${path}`;
  const privacy = `${base}/${ctx.locale}/privacy`;
  const values = {
    reference: oneLine(params.reference ?? ""),
    validUntil: params.validUntil ? formatDay(oneLine(params.validUntil), ctx.locale) : "none",
    action: params.action ? oneLine(params.action) : "none",
    salesName: params.salesName ? oneLine(params.salesName) : "none",
    count: params.count ?? 1,
    missing: template === "completeProfile" ? missingLabels((k) => t(k), params.missing) : "",
  };

  const subject = oneLine(t("subject", values));
  const intro = t("intro", values);
  const cta = t("cta");
  const dpo = c("dpoContact", { dpoEmail: ctx.dpoEmail });
  const footer = c("footer");
  const privacyLabel = c("privacyLink");

  const text = [c("greeting"), "", intro, "", `${cta}: ${link}`, "", "--", footer, dpo, `${privacyLabel}: ${privacy}`].join("\n");
  const html = `<!doctype html><html lang="${ctx.locale}"><body style="margin:0;background:${BRAND.soft};font-family:Arial,Helvetica,sans-serif;color:${BRAND.dark}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px">
<tr><td style="background:${BRAND.blue};color:#ffffff;padding:16px 24px;font-size:18px;font-weight:bold">${esc(c("brand"))}</td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.5"><p style="margin:0 0 12px">${esc(c("greeting"))}</p><p style="margin:0 0 20px">${esc(intro)}</p>
<a href="${esc(link)}" style="display:inline-block;background:${BRAND.orange};color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:bold">${esc(cta)}</a></td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid ${BRAND.soft};font-size:12px;line-height:1.5;color:#555555">${esc(footer)}<br>${esc(dpo)}<br><a href="${esc(privacy)}" style="color:${BRAND.blue}">${esc(privacyLabel)}</a></td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}
