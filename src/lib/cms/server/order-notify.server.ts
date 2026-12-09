import "server-only";
import { enqueueEmail } from "@/lib/email/enqueue.server";
import { memberRecipients, type NotifyFlag, type Recipient } from "@/lib/email/recipients.server";

type Flag = NotifyFlag;

type Order = { id: string; reference: string; companyId: string };
const path = (o: Order) => `/account/orders/${o.id}`;

/** All notifications only enqueue (never send inline) and never throw. */
async function fanOut(o: Order, flag: Flag, build: (r: Recipient) => Parameters<typeof enqueueEmail>[0]) {
  try {
    for (const r of await memberRecipients(o.companyId, flag)) await enqueueEmail(build(r));
  } catch {
    console.warn("order notification failed");
  }
}

export const notifyQuoted = (o: Order, v: { version: number; validUntil: string; salesName: string }) =>
  fanOut(o, "notify_order_updates", (r) => ({
    to: r.email, template: "quoted", locale: r.locale, toUserId: r.userId,
    params: { reference: o.reference, path: path(o), validUntil: v.validUntil.slice(0, 10), salesName: v.salesName },
    dedupeKey: `quoted:${o.id}:v${v.version}:${r.userId}`,
  }));

/** Generic status update (digest template, count 1); `stamp` makes the key unique per transition. */
export const notifyStatus = (o: Order, stamp: string) =>
  fanOut(o, "notify_order_updates", (r) => ({
    to: r.email, template: "digest", locale: r.locale, toUserId: r.userId,
    params: { reference: o.reference, path: path(o), count: 1 },
    dedupeKey: `status:${o.id}:${stamp}:${r.userId}`,
  }));

export const notifyStaffMessage = (o: Order, m: { id: string; salesName: string }) =>
  fanOut(o, "notify_messages", (r) => ({
    to: r.email, template: "message", locale: r.locale, toUserId: r.userId,
    params: { reference: o.reference, path: path(o), salesName: m.salesName },
    dedupeKey: `msg:${m.id}:${r.userId}`,
  }));
