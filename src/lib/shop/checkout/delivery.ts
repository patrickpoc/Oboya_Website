import { z } from "zod";
import { getWorldCountryByCode } from "@/lib/contact/world-countries";

export const INCOTERMS = ["EXW", "FOB", "CIF", "DAP", "DDP", "NOT_SURE"] as const;
export type Incoterm = (typeof INCOTERMS)[number];
export const DESTINATION_PORT_MAX = 120;
export { SAMPLE_MAX_QUANTITY } from "@/lib/shop/quantity";

export interface DeliveryDetails {
  destinationCountry?: string;
  destinationPort?: string;
  desiredDate?: string;
  incoterm?: Incoterm | "";
}

/** Control and format (bidi etc.) characters, newlines included, become spaces so free text cannot inject lines into notes. */
export function stripControlChars(value: string) {
  return value.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim();
}

export const RFQ_DETAILS_HEADER = "— Request details (system) —";
export const RFQ_CUSTOMER_HEADER = "— Customer message —";

/** Keeps line breaks for readability but drops other control/format characters. */
export function sanitizeCustomerMessage(value: string) {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[^\P{Cc}\n\t]|\p{Cf}/gu, " ")
    .trim();
}

/** Generated summary first under a fixed header; customer text last so it cannot impersonate system lines. */
export function composeRfqMessage(customerMessage: string, summary: string) {
  const text = sanitizeCustomerMessage(customerMessage);
  return [
    summary && `${RFQ_DETAILS_HEADER}\n${summary}`,
    text && `${RFQ_CUSTOMER_HEADER}\n${text}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

function utcDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

/** Server-side schema. The date may be today in any timezone (one day of slack), never earlier. */
export function deliverySchema(now = new Date()) {
  const earliest = utcDay(new Date(now.getTime() - 24 * 3600 * 1000));
  return z.object({
    destinationCountry: z.preprocess(
      emptyToUndefined,
      z.string().trim().length(2).toUpperCase().refine((code) => Boolean(getWorldCountryByCode(code))).optional()
    ),
    destinationPort: z.preprocess(
      emptyToUndefined,
      z.string().transform(stripControlChars).pipe(z.string().max(DESTINATION_PORT_MAX)).optional()
    ),
    desiredDate: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .refine((value) => {
          const d = new Date(`${value}T00:00:00Z`);
          return !Number.isNaN(d.getTime()) && utcDay(d) === value && value >= earliest;
        })
        .optional()
    ),
    incoterm: z.preprocess(emptyToUndefined, z.enum(INCOTERMS).optional()),
  });
}

export function parseDelivery(raw: unknown, now?: Date) {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return deliverySchema(now).safeParse({
    destinationCountry: source.destinationCountry,
    destinationPort: source.destinationPort,
    desiredDate: source.desiredDate,
    incoterm: source.incoterm,
  });
}

/** Plain-text lines staff read in the existing admin/CRM message field. */
export function summarizeRfqExtras(
  delivery: DeliveryDetails,
  samples: Array<{ sku: string; quantity: number }>
): string {
  const lines: string[] = [];
  const country = delivery.destinationCountry
    ? (getWorldCountryByCode(delivery.destinationCountry)?.name ?? delivery.destinationCountry)
    : "";
  if (country) lines.push(`Destination country: ${country}`);
  if (delivery.destinationPort) lines.push(`Destination port/city: ${stripControlChars(delivery.destinationPort)}`);
  if (delivery.desiredDate) lines.push(`Desired delivery date: ${delivery.desiredDate}`);
  if (delivery.incoterm) lines.push(`Incoterm: ${delivery.incoterm === "NOT_SURE" ? "Not sure" : delivery.incoterm}`);
  if (samples.length) {
    lines.push(`Sample request: ${samples.map((s) => `${s.sku} x${s.quantity}`).join(", ")}`);
  }
  return lines.join("\n");
}
